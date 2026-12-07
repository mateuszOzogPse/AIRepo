# Instrukcja użytkownika: przygotowanie stacji Windows

Jednorazowe przygotowanie komputera z Windows do pracy z `mxnb` i do scenariuszy weryfikacji
([`windows-verification.md`](windows-verification.md)) oraz rozwiązania problemów, które wystąpiły przy pierwszej
konfiguracji. Polecenia są dla **Windows PowerShell**; odpowiedniki dla `cmd` – w sekcji
[„Praca w cmd zamiast PowerShell”](#praca-w-cmd-zamiast-powershell).

Ścieżki w przykładach to ścieżki ze stacji, na której robiliśmy pierwszą konfigurację (`C:\DEV\github\AIRepo`,
`C:\DEV\Sdk`, Temurin 21) – podstaw własne.

## Podstawy

- **Gdzie są instrukcje:** `AIRepo\tools\mx-native-builder\docs\` – ten plik (`windows-setup.md`) i scenariusze
  (`windows-verification.md`) (dokumentacja narzędzia jest
  w `tools\mx-native-builder\docs`, w katalogu głównym repozytorium nie ma folderu `docs`). Najwygodniej czytać w
  VS Code (podgląd Markdown: Ctrl+Shift+V) albo na GitHubie w gałęzi `claude/brave-allen-5w50hb`.
- **PowerShell czy cmd:** w PowerShell znak zachęty zaczyna się od `PS` (np. `PS C:\DEV\github\AIRepo>`); w `cmd`
  jest sam `C:\…>`. Zmienne `$B`, `$cfg`, `$repo` działają tylko w PowerShell.
- **Katalog roboczy:** wszystkie polecenia `npm` i `npx mxnb` uruchamiaj w `AIRepo\tools\mx-native-builder`
  (znak zachęty kończy się na `…\tools\mx-native-builder>`).
- **Zmienne i PATH ustawione w oknie** (`$B = …`, `$env:PATH = …`, `set …` w cmd) działają **tylko w tym oknie**. Po
  otwarciu nowego okna ustaw je ponownie albo zapisz na stałe (krok „4. Ustawienia na stałe”).
- **Wklejanie poleceń:** najlepiej po jednym. Polecenie z `` ` `` na końcu linii (PowerShell) ciągnie się w następnej
  linii – wklej obie naraz. Długie polecenie w `cmd` może się zawinąć na ekranie – to nie jest wynik.
- **Czerwona ramka „NativeCommandError” w PowerShell** przy poleceniach z `2>&1` (np. `keytool -help 2>&1`,
  `java -version 2>&1`) to nie błąd: te programy piszą na strumień błędów, a Windows PowerShell 5.1 oznacza każdą
  taką linię na czerwono. Liczy się treść (np. „Key and Certificate Management Tool”), nie kolor.

---

## 1. Repozytorium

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

## 2. Wymagane programy

```powershell
node --version          # v22.13 lub nowszy (22 LTS albo 24 LTS)
git --version
java -version
$env:ANDROID_HOME
Get-ChildItem "C:\Program Files\Mendix" | Select-Object Name
Get-ChildItem "C:\Program Files\Eclipse Adoptium", "C:\Program Files\Java", "C:\Program Files\Microsoft", "C:\Program Files\Zulu" -ErrorAction SilentlyContinue | Select-Object FullName
```

| Program               | Wymaganie                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Node.js               | **≥ 22.13** (22 LTS albo 24 LTS, D4). Starsza wersja → sprawdzenie środowiska zgłosi błąd; aktualizacja: instalator `.msi` z https://nodejs.org albo nvm-windows (`nvm install 22`), potem nowe okno i `npm install` |
| git                   | dowolna aktualna                                                                                                              |
| JDK                   | `keytool`, `jarsigner`, `java` w PATH (testy podpisu). Do Gradle ≥ 17 (zalecany 17, sprawdzamy też 21). Dla MxBuild – JDK ustawiony w Studio Pro (patrz niżej) |
| Studio Pro            | 11.17.0 – katalog `C:\Program Files\Mendix\11.17.0` (autodetekcja `mxbuild.exe` go znajduje)                                   |
| Android SDK           | `platforms\android-37`, `build-tools\37.0.0` (z `zipalign.exe` i `lib\apksigner.jar`), `ndk\27.3.13750724`, `platform-tools` |

**JDK dla MxBuild:** w Studio Pro **Edit → Preferences → Deployment → JDK directory** oraz w projekcie **App Settings
→ Runtime → Java version**. Projekt AIAppMobile ma ustawioną Javę 25 (`mendixJavaVersion = 25`) – jeśli Studio Pro
wskazuje inny JDK, a projekt się buduje, odeślij oba ustawienia (wtedy poprawimy wymaganie w sprawdzeniu środowiska).

## 3. JDK w PATH (gdy `keytool` / `java` „is not recognized”)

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

## 4. Ustawienia na stałe (żeby nie powtarzać w każdym oknie)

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

## 5. Komponenty SDK

```powershell
Get-ChildItem "$env:ANDROID_HOME\build-tools", "$env:ANDROID_HOME\platforms", "$env:ANDROID_HOME\ndk", "$env:ANDROID_HOME\cmake", "$env:ANDROID_HOME\cmdline-tools" -ErrorAction SilentlyContinue | Select-Object FullName
Test-Path "$env:ANDROID_HOME\build-tools\37.0.0\zipalign.exe", "$env:ANDROID_HOME\build-tools\37.0.0\lib\apksigner.jar"
```

Brakujące (gdy jest `cmdline-tools`):

```powershell
& "$env:ANDROID_HOME\cmdline-tools\latest\bin\sdkmanager.bat" "platforms;android-37" "build-tools;37.0.0" "ndk;27.3.13750724" "platform-tools"
```

Bez `cmdline-tools` – Android Studio → SDK Manager („SDK Platforms”, „SDK Tools”, „Show Package Details”).

## 6. Zależności narzędzia i zmienne pomocnicze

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

## 7. Keystore testowy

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

---

## Okno administratora (inne konto Windows)

Na stacjach, na których build wymaga uprawnień administratora, okno „Uruchom jako administrator” może działać na
**innym koncie** niż zwykłe (np. konto administracyjne `Majster.PSE` zamiast `ca523`). To jest w porządku, ale:

- sprawdź konto i katalogi: `echo %USERNAME% %USERPROFILE% %TEMP% %LOCALAPPDATA%`;
- ustawienia „na stałe” (`setx ANDROID_HOME`, `Path` w „zmiennych środowiskowych dla konta”) są **per konto** –
  ustaw je dla konta administracyjnego albo w każdym oknie (`set …`, patrz niżej);
- `%USERPROFILE%\mxnb` (`$B`), pamięć numerów builda (`%LOCALAPPDATA%\mxnb`), cache szablonu i Gradle
  (`%USERPROFILE%\.gradle`) są osobne dla każdego konta – pracuj zawsze z tego samego rodzaju okna;
- w oknie administratora można używać krótkich ścieżek w `C:\` (np. `C:\mxnb\AIAppMobile`) – zalecane dla `workDir`.

---

## Praca w cmd zamiast PowerShell

`npm` i `npx` działają w `cmd` tak samo; inna jest składnia: `set "NAZWA=wartość"` zamiast `$env:NAZWA = …`,
`%NAZWA%` zamiast `$NAZWA`, `cd /d` przy zmianie dysku. Wiersz polecenia: Start → `cmd`. Same polecenia scenariuszy są w [`windows-verification.md`](windows-verification.md).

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

**Testy automatyczne (S1) w cmd:**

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
| `git pull`: „You are not currently on a branch”                                           | detached HEAD – `git switch claude/brave-allen-5w50hb`, potem `git pull` (krok „1. Repozytorium”)                                                                    |
| Nie ma pliku instrukcji w `docs`                                                          | plik jest w `tools\mx-native-builder\docs\`, nie w głównym katalogu; `git log --oneline -1` – czy jest najnowszy commit                                |
| `'keytool' is not recognized as an internal or external command…`                         | to komunikat `cmd` (w PowerShell brzmi „The term … is not recognized”); JDK nie jest w PATH – krok „3. JDK w PATH”                                                 |
| Czerwona ramka „NativeCommandError” z normalną treścią                                    | PowerShell 5.1 oznacza tak wyjście programów na stderr przy `2>&1` – nie błąd                                                                           |
| `$repo` wskazuje `C:\`, polecenia `npx mxnb` nie działają                                | zmienne ustawione / polecenia uruchomione w katalogu głównym repozytorium zamiast w `tools\mx-native-builder`                                          |
| `npm test`: `skipped 9`                                                                   | brak JDK w PATH w tym oknie (krok „3. JDK w PATH”) – pomijane testy prawdziwego keytool/jarsigner/apksigner                                                        |
| Sprawdzenie środowiska: Node.js – „wymagana wersja ≥ 22.13.0”                             | Node starszy niż 22.13 – zaktualizuj Node (krok „2. Wymagane programy”), nowe okno, `npm install`                                                                        |
| Sprawdzenie środowiska: Android SDK nie znaleziony                                        | puste `ANDROID_HOME` – `setx ANDROID_HOME "<ścieżka SDK>"` + nowe okno (krok „4. Ustawienia na stałe”) albo `androidHome` w `build-config.json`                             |
| Ustawione zmienne / PATH „znikają”                                                        | `$env:…`, `$B`, `set …` działają tylko w bieżącym oknie – ustaw ponownie albo na stałe (krok „4. Ustawienia na stałe”)                                                      |
| Zapis do `C:\mxnb` – EPERM / brak uprawnień                                              | w zwykłym oknie używaj `%USERPROFILE%\mxnb` (`$B`); w oknie administratora `C:\mxnb` jest OK                                                           |
| Ustawienia / pliki „zniknęły” po zmianie okna                                             | okno administratora może działać na innym koncie – sekcja „Okno administratora”                                                                         |
