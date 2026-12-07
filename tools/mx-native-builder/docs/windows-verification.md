# Scenariusze weryfikacji na Windows

Wszystko, czego nie da się sprawdzić w chmurze (Windows, MxBuild, Gradle, Android SDK, urządzenie). Scenariusze są
ułożone w kolejności wykonania – późniejsze korzystają z konfiguracji i wyników wcześniejszych. Numery w nawiasach
`[H…]` to punkty listy w `handoff.md`.

Każdy scenariusz: **Cel → Kroki → Oczekiwane → Odeślij**. Przy rozbieżności wystarczy wkleić wyjście konsoli
(i ewentualnie `build.log`) – nie trzeba diagnozować.

Szacowany czas: S0–S3 ok. 1 h, S4–S5 ok. 1 h, S6 1–2 h (pierwszy build Gradle pobiera dużo zależności), S7–S9 ok.
1 h, S10 ok. 30 min, S11 – w zależności od dostępu do Studio Pro / starego buildera.

Polecenia są podane dla **Windows PowerShell**. S1 ma też wersję dla **Wiersza polecenia (`cmd`)** – patrz
[„Praca w cmd zamiast PowerShell”](#praca-w-cmd-zamiast-powershell). Typowe problemy z pierwszych uruchomień:
[„Najczęstsze problemy”](#najczęstsze-problemy).

## Podstawy (przeczytaj przed S0)

- **Gdzie jest ten plik:** `AIRepo\tools\mx-native-builder\docs\windows-verification.md` (dokumentacja narzędzia jest
  w `tools\mx-native-builder\docs`, w katalogu głównym repozytorium nie ma folderu `docs`). Najwygodniej czytać w
  VS Code (podgląd Markdown: Ctrl+Shift+V) albo na GitHubie w gałęzi `claude/brave-allen-5w50hb`.
- **PowerShell czy cmd:** w PowerShell znak zachęty zaczyna się od `PS` (np. `PS C:\DEV\github\AIRepo>`); w `cmd`
  jest sam `C:\…>`. Zmienne `$B`, `$cfg`, `$repo` działają tylko w PowerShell.
- **Katalog roboczy:** wszystkie polecenia `npm` i `npx mxnb` uruchamiaj w `AIRepo\tools\mx-native-builder`
  (znak zachęty kończy się na `…\tools\mx-native-builder>`).
- **Zmienne i PATH ustawione w oknie** (`$B = …`, `$env:PATH = …`, `set …` w cmd) działają **tylko w tym oknie**. Po
  otwarciu nowego okna ustaw je ponownie albo zapisz na stałe (patrz S0, krok 4).
- **Wklejanie poleceń:** najlepiej po jednym. Polecenie z `` ` `` na końcu linii (PowerShell) ciągnie się w następnej
  linii – wklej obie naraz. Długie polecenie w `cmd` może się zawinąć na ekranie – to nie jest wynik.
- **Czerwona ramka „NativeCommandError” w PowerShell** przy poleceniach z `2>&1` (np. `keytool -help 2>&1`,
  `java -version 2>&1`) to nie błąd: te programy piszą na strumień błędów, a Windows PowerShell 5.1 oznacza każdą
  taką linię na czerwono. Liczy się treść (np. „Key and Certificate Management Tool”), nie kolor.

---

## S0. Przygotowanie (raz)

### 1. Repozytorium

```powershell
cd C:\DEV\github\AIRepo          # Twój katalog z klonem
git status -sb
git log --oneline -1
```

Oczekiwane: `## claude/brave-allen-5w50hb...origin/claude/brave-allen-5w50hb` i najnowszy commit gałęzi. Aktualizacja:
`git pull`.

**„You are not currently on a branch” przy `git pull`** (tryb „detached HEAD”, np. po `git checkout <commit>`): nowe
commity są już pobrane, trzeba tylko wrócić na gałąź:

```powershell
git status                                    # czy są zmienione pliki?
git switch claude/brave-allen-5w50hb          # gdy brak lokalnej gałęzi: git switch -c claude/brave-allen-5w50hb --track origin/claude/brave-allen-5w50hb
git pull
```

Gdy `git status` pokazuje zmienione pliki, których nie potrzebujesz: najpierw `git stash push -u -m "przed przelaczeniem"`.
Gdy `git switch` ostrzega o commitach, które przepadną – zatrzymaj się i odeślij komunikat.

Plik obecny w gicie, ale nie na dysku: `git checkout -- tools/mx-native-builder/docs/windows-verification.md`.

### 2. Wymagane programy

```powershell
node --version          # v24.x (wymagane ≥ 24)
git --version
java -version
$env:ANDROID_HOME
Get-ChildItem "C:\Program Files\Mendix" | Select-Object Name
Get-ChildItem "C:\Program Files\Eclipse Adoptium", "C:\Program Files\Java", "C:\Program Files\Microsoft", "C:\Program Files\Zulu" -ErrorAction SilentlyContinue | Select-Object FullName
```

| Program               | Wymaganie                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Node.js               | **24.x** (`engines` narzędzia, `.nvmrc` szablonu). Node 22 → sprawdzenie środowiska zgłosi błąd. Instalator `.msi` z https://nodejs.org (24 LTS) albo nvm-windows (`nvm install 24`, `nvm use 24`), potem nowe okno i `npm install` |
| git                   | dowolna aktualna                                                                                                              |
| JDK                   | `keytool`, `jarsigner`, `java` w PATH (testy podpisu). Do Gradle ≥ 17 (zalecany 17, sprawdzamy też 21). Dla MxBuild – JDK ustawiony w Studio Pro (patrz niżej) |
| Studio Pro            | 11.17.0 – katalog `C:\Program Files\Mendix\11.17.0` (autodetekcja `mxbuild.exe` go znajduje)                                   |
| Android SDK           | `platforms\android-37`, `build-tools\37.0.0` (z `zipalign.exe` i `lib\apksigner.jar`), `ndk\27.3.13750724`, `platform-tools` |

**JDK dla MxBuild:** w Studio Pro **Edit → Preferences → Deployment → JDK directory** oraz w projekcie **App Settings
→ Runtime → Java version**. Projekt AIAppMobile ma ustawioną Javę 25 (`mendixJavaVersion = 25`) – jeśli Studio Pro
wskazuje inny JDK, a projekt się buduje, odeślij oba ustawienia (wtedy poprawimy wymaganie w sprawdzeniu środowiska).

### 3. JDK w PATH (gdy `keytool` / `java` „is not recognized”)

Znajdź JDK (folder nad `bin`):

```powershell
Get-ChildItem "C:\Program Files" -Recurse -Filter keytool.exe -Depth 4 -ErrorAction SilentlyContinue | Select-Object FullName
```

Dodaj go w bieżącym oknie (przykład dla Temurin 21):

```powershell
$env:PATH = "C:\Program Files\Eclipse Adoptium\jdk-21.0.2.13-hotspot\bin;$env:PATH"
Get-Command keytool, jarsigner, java | Select-Object Source
```

Oczekiwane: trzy ścieżki z `…\jdk-…\bin\`. Dodatkowa `java.exe` w `C:\Program Files\Common Files\Oracle\Java\javapath`
(skrót instalatora Oracle) niżej na liście nie przeszkadza – liczy się pierwsza.

Brak JDK: zainstaluj Temurin (`.msi`) z https://adoptium.net/temurin/releases (Windows x64, JDK 17; JDK 25 – jeśli
wymaga go Studio Pro).

### 4. Ustawienia na stałe (żeby nie powtarzać w każdym oknie)

- `ANDROID_HOME` (ścieżka nie jest tajna, `setx` jest tu w porządku; działa od **następnego** okna):

  ```powershell
  setx ANDROID_HOME "C:\DEV\Sdk"          # Twoja ścieżka do SDK
  $env:ANDROID_HOME = "C:\DEV\Sdk"        # bieżące okno
  ```

  Gdy `ANDROID_HOME` jest puste, SDK bywa w `C:\DEV\Sdk` albo w domyślnym miejscu Android Studio
  (`Test-Path "$env:LOCALAPPDATA\Android\Sdk"`).

- JDK w PATH: Start → „zmienne środowiskowe” → „Edytuj zmienne środowiskowe dla konta” → `Path` → Edytuj → Nowy →
  `C:\…\jdk-…\bin`. **Nie** przez `setx PATH` (potrafi obciąć długą wartość).
- Hasła (`MXNB_KEYSTORE_PASS`, `MXNB_KEY_PASS`) – **nigdy** na stałe ani przez `setx` (jawny tekst w rejestrze);
  tylko w bieżącym oknie.

### 5. Komponenty SDK

```powershell
Get-ChildItem "$env:ANDROID_HOME\build-tools", "$env:ANDROID_HOME\platforms", "$env:ANDROID_HOME\ndk", "$env:ANDROID_HOME\cmake", "$env:ANDROID_HOME\cmdline-tools" -ErrorAction SilentlyContinue | Select-Object FullName
Test-Path "$env:ANDROID_HOME\build-tools\37.0.0\zipalign.exe", "$env:ANDROID_HOME\build-tools\37.0.0\lib\apksigner.jar"
```

Brakujące (gdy jest `cmdline-tools`):

```powershell
& "$env:ANDROID_HOME\cmdline-tools\latest\bin\sdkmanager.bat" "platforms;android-37" "build-tools;37.0.0" "ndk;27.3.13750724" "platform-tools"
```

Bez `cmdline-tools` – Android Studio → SDK Manager („SDK Platforms”, „SDK Tools”, „Show Package Details”).

### 6. Zależności narzędzia i zmienne pomocnicze

```powershell
cd C:\DEV\github\AIRepo\tools\mx-native-builder
npm install
```

Oczekiwane: `added … packages` (ostrzeżenia `npm warn` nie przeszkadzają, `npm error` – tak).

Zmienne używane we wszystkich scenariuszach (w **każdym nowym oknie** PowerShell, w katalogu
`tools\mx-native-builder`):

```powershell
$B    = "$env:USERPROFILE\mxnb"                # katalog testowy (C:\mxnb wymaga uprawnień administratora)
$cfg  = "$B\test\build-config.json"
$repo = "C:\DEV\github\AIRepo"                  # katalog główny repozytorium (Twoja ścieżka)
New-Item -ItemType Directory -Force "$B\test", "$B\keys", "$B\src" | Out-Null
$B; $cfg; $repo
```

Oczekiwane: `C:\Users\<login>\mxnb`, `C:\Users\<login>\mxnb\test\build-config.json`, `C:\DEV\github\AIRepo`.

### 7. Keystore testowy

JKS – pozwala na różne hasło keystore i klucza; hasła testowe, tylko do tych scenariuszy. Obie linie wklej naraz:

```powershell
keytool -genkeypair -keystore "$B\keys\test.jks" -storetype JKS -alias app -keyalg RSA -keysize 2048 `
  -validity 10000 -dname "CN=mxnb test" -storepass Test1234 -keypass Klucz5678
keytool -list -keystore "$B\keys\test.jks" -storepass Test1234
```

Oczekiwane: „Generating 2 048 bit RSA key pair…”, ostrzeżenie „The JKS keystore uses a proprietary format…” (OK –
celowo JKS), w `-list`: `app, <data>, PrivateKeyEntry,` i `Certificate fingerprint (SHA-256): …`. Data może być po
polsku (`7 gru 2026`) – nie przeszkadza (narzędzie wymusza angielskie komunikaty `keytool`).

Zanotuj odcisk SHA-256 – porównujemy go w S4, S7, S8. „Keystore file exists” → `Remove-Item "$B\keys\test.jks"` i
ponownie.

**Odeślij:** wersje z kroku 2, ustawienie JDK ze Studio Pro, listę komponentów SDK z kroku 5.

---

## S1. Testy automatyczne [H5, H8, H11, H13, H15]

**Cel:** wszystkie testy przechodzą na Windows, łącznie z tymi, które w chmurze są pomijane (`.bat`, prawdziwe
keytool/jarsigner, prawdziwy zipalign/apksigner z `ANDROID_HOME`).

**Warunki** (inaczej część testów jest pomijana – `skipped` > 0): Node 24, JDK w PATH (S0 krok 3), `ANDROID_HOME`
z `build-tools\37.0.0` (S0 kroki 4–5) – **w tym samym oknie**, w którym uruchamiasz testy.

```powershell
npm test 2>&1 | Tee-Object "$B\test\npm-test.txt" | Select-Object -Last 12
Select-String -Path "$B\test\npm-test.txt" -Pattern "# SKIP|✖|not ok"
npm run lint
npm run format:check

$env:MXNB_NETWORK_TESTS = '1'; npm run test:network; Remove-Item Env:MXNB_NETWORK_TESTS
npm run test:golden
```

Wersja dla `cmd` – patrz [„Praca w cmd zamiast PowerShell”](#praca-w-cmd-zamiast-powershell).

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
| JDK dla MxBuild / JDK dla Gradle          | JDK ze Studio Pro (S0 krok 2) / `C:\Program Files\Eclipse Adoptium\jdk-21.0.2.13-hotspot` |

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

- 6a: kroki `[1/10]`…`[10/10]`; w `[8/10]` co ~15 s „Gradle: N zadań, teraz :…”, `BUILD SUCCESSFUL`, linie
  `releaseApk: …app-appstore-release-unsigned.apk`, `debugApk: …app-appstore-debug.apk`,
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
`apksigner verify` → `Verifies`, `v2 … true`, `v3 … true`, „Signer #1 certificate SHA-256 digest” = odcisk z S0 (bez
dwukropków, małe litery); ostatnie polecenie → `True` (APK z Gradle bez zmian).

**Odeślij:** wyjście `[9/10]` i `apksigner verify`.

---

## S8. Podpis AAB i bundletool [H16]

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
Get-FileHash "$d\release-signed.apk", "$d\debug.apk" -Algorithm SHA256 | Select-Object Hash, Path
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

- 9a: `build-report.json`, `build.log`, `checksums.sha256`, `debug.apk`, `release-signed.aab`, `release-signed.apk`,
  `release-unsigned.aab`, `release-unsigned.apk`; sumy z `certutil` (małe litery) i `Get-FileHash` (wielkie) równe
  wpisom w `checksums.sha256` (porównanie bez wielkości liter); w raporcie `versionName 1.1.1`, `versionCode 1`,
  szablon `v21.0.1`, toolkit `1.0.127`, `signing.signed True`, `certSha256` = odcisk; `[1/10]` w `build.log` co
  najwyżej raz (log tylko z ostatniego uruchomienia).
- 9b: zostają tylko `build-report.json`, `build.log`, `checksums.sha256`, `debug.apk`, `release-unsigned.apk`.
- 9c: plik pamięci zawiera `myapp.aiappmobile` (lub Twój identyfikator) z `buildNumber 1`; `--strict-version` →
  błąd „numer builda 1 nie jest większy od ostatnio zbudowanego … (--strict-version)” przed `[1/10]`; `--bump` z
  `--from` → błąd „--bump wymaga pełnego buildu”; `--bump` → „Numer builda: 1 → 2 (zapisano w …)”, w konfiguracji
  `"buildNumber": 2` (reszta pliku bez zmian), nowy katalog `1.1.1-b2`, w pamięci `buildNumber 2`.

**Odeślij:** wyniki z 9a–9c (listy plików, porównanie sum, fragment raportu, komunikaty z 9c).

---

## S10. Test na urządzeniu [H18]

Według [`e2e-checklist.md`](e2e-checklist.md), sekcje A i B (C opcjonalnie). Uwaga: podpisany (release) APK nie
połączy się z `http://localhost:8080/` – do sekcji A potrzebny runtime **https** (zmień `app.runtimeUrl`, zbuduj z
`--bump --sign`); `debug.apk` z lokalnym runtime + `adb reverse tcp:8080 tcp:8080`.

**Odeślij:** tabelę punktów ✅/❌, model urządzenia i wersję Androida, zrzuty A3 (ikona), A5 (splash), A6 (strona
startowa).

---

## S11. Rozpoznanie zachowania Mendixa (opcjonalnie, rozstrzyga otwarte punkty M0) [H1, H4, H10]

Wymaga Studio Pro i (11c) starego Native Mobile Builder. **Zawsze na kopii projektu** (`$B\src\…`).

**11a – akcje JavaScript w natywnej nanoflow (T0.1):** w kopii projektu dodaj do dowolnej nanoflow używanej na
stronie natywnej akcję `SetStorageItemString` (moduł NanoflowCommons), zapisz, zamknij Studio Pro, potem:

```powershell
npx mxnb run -c $cfg      # z projectFile wskazującym kopię, skipMxBuild: false
Get-ChildItem -Recurse "$B\src\AIAppMobile\deployment\native\javascript-actions" | Select-Object FullName
Get-ChildItem -Recurse "$B\src\AIAppMobile\deployment\native\javascript-actions" -Filter *.json | ForEach-Object { $_.FullName; Get-Content $_.FullName }
Get-Content "$B\AIAppMobile\.native_dependencies"
```

Odeślij listę plików i treść JSON-ów – sprawdzamy założony format `{"nativeDependencies": {...}}`.

**11b – splash (T0.2):** w konfiguracji ustaw `"assets": { "splash": "<własny PNG o proporcjach innych niż ekran, np. kwadrat 2000×2000 z napisem przy krawędziach>" }`
(T1.12 wymaga ≥ 1440×2562 – użyj np. 3000×3000), zbuduj, zainstaluj i porównaj z tym samym obrazkiem w starym
builderze. Odeślij zrzuty: czy builder przycina obraz (cover), czy dopasowuje z tłem (contain).

**11c – capabilities a `.native_dependencies` (T1.11):** w starym Native Mobile Builder na kopii projektu włącz
„Push notifications”, zrób „Configure locally” i odeślij `.native_dependencies` oraz sekcję `dependencies` z
`package.json` wygenerowanego projektu – czy pakiety `@react-native-firebase/*` są w obu plikach, czy tylko w
`package.json`.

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

---

## Praca w cmd zamiast PowerShell

`npm` i `npx` działają w `cmd` tak samo; inna jest składnia: `set "NAZWA=wartość"` zamiast `$env:NAZWA = …`,
`%NAZWA%` zamiast `$NAZWA`, `cd /d` przy zmianie dysku. Wiersz polecenia: Start → `cmd`.

**Okno i zmienne** (w każdym nowym oknie):

```bat
cd /d C:\DEV\github\AIRepo\tools\mx-native-builder
set "PATH=C:\Program Files\Eclipse Adoptium\jdk-21.0.2.13-hotspot\bin;%PATH%"
set "ANDROID_HOME=C:\DEV\Sdk"
set "B=%USERPROFILE%\mxnb"
set "cfg=%B%\test\build-config.json"
if not exist "%B%\test" mkdir "%B%\test"
```

**Sprawdzenie** (oczekiwane: ścieżki z `jdk-…\bin`, `zipalign OK`, `apksigner OK`; wklejaj po jednej linii):

```bat
node --version
where keytool jarsigner java
if exist "%ANDROID_HOME%\build-tools\37.0.0\zipalign.exe" (echo zipalign OK) else (echo BRAK zipalign)
if exist "%ANDROID_HOME%\build-tools\37.0.0\lib\apksigner.jar" (echo apksigner OK) else (echo BRAK apksigner)
```

Przy `BRAK …`: `dir /b "%ANDROID_HOME%\build-tools"`.

**S1 w cmd:**

```bat
npm test > "%B%\test\npm-test.txt" 2>&1
findstr /c:"# pass" /c:"# fail" /c:"# skipped" "%B%\test\npm-test.txt"
findstr /c:"# SKIP" /c:"not ok" "%B%\test\npm-test.txt"
notepad "%B%\test\npm-test.txt"
```

`npm test` z przekierowaniem nic nie wypisuje (~1 min) – poczekaj na znak zachęty. Wynik w pliku jest w formacie TAP
(`# pass 209`). Oczekiwane: `# pass 209`, `# fail 0`, `# skipped 0`; drugi `findstr` – nic.
„The system cannot find the path specified” → nie ustawiono `B` albo nie ma katalogu `%B%\test` (polecenia wyżej).

**Dalsze scenariusze:** polecenia `npx mxnb …` przepisuje się wprost (`-c "%cfg%"`), hasła: `set "MXNB_KEYSTORE_PASS=…"`.
Polecenia PowerShell bez prostych odpowiedników (`Get-FileHash`, `ConvertFrom-Json`, `Measure-Command`,
`Get-CimInstance` w S6 i S9) – na te kroki otwórz PowerShell albo poproś o wersję dla cmd.

---

## Najczęstsze problemy

| Objaw                                                                                     | Przyczyna i rozwiązanie                                                                                                                                 |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `git pull`: „You are not currently on a branch”                                           | detached HEAD – `git switch claude/brave-allen-5w50hb`, potem `git pull` (S0 krok 1)                                                                    |
| Nie ma `windows-verification.md`                                                          | plik jest w `tools\mx-native-builder\docs\`, nie w głównym katalogu; `git log --oneline -1` – czy jest najnowszy commit                                |
| `'keytool' is not recognized as an internal or external command…`                         | to komunikat `cmd` (w PowerShell brzmi „The term … is not recognized”); JDK nie jest w PATH – S0 krok 3                                                 |
| Czerwona ramka „NativeCommandError” z normalną treścią                                    | PowerShell 5.1 oznacza tak wyjście programów na stderr przy `2>&1` – nie błąd                                                                           |
| `$repo` wskazuje `C:\`, polecenia `npx mxnb` nie działają                                | zmienne ustawione / polecenia uruchomione w katalogu głównym repozytorium zamiast w `tools\mx-native-builder`                                          |
| `npm test`: `skipped 9`                                                                   | brak JDK w PATH w tym oknie (S0 krok 3) – pomijane testy prawdziwego keytool/jarsigner/apksigner                                                        |
| Sprawdzenie środowiska: Node.js – „wymagana wersja ≥ 24”                                  | zainstalowany Node 22 – zainstaluj Node 24 (S0 krok 2), nowe okno, `npm install`                                                                        |
| Sprawdzenie środowiska: Android SDK nie znaleziony                                        | puste `ANDROID_HOME` – `setx ANDROID_HOME "<ścieżka SDK>"` + nowe okno (S0 krok 4) albo `androidHome` w `build-config.json`                             |
| Ustawione zmienne / PATH „znikają”                                                        | `$env:…`, `$B`, `set …` działają tylko w bieżącym oknie – ustaw ponownie albo na stałe (S0 krok 4)                                                      |
| Zapis do `C:\mxnb` – EPERM / brak uprawnień                                              | używaj `%USERPROFILE%\mxnb` (`$B`)                                                                                                                     |
