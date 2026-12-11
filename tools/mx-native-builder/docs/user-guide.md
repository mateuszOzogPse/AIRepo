# Przewodnik użytkownika – mx-native-builder (`mxnb`)

Najważniejsze informacje o narzędziu: co robi, jak przygotować stację, co wpisać w konfiguracji, jak budować i
podpisywać aplikację oraz jak rozwiązać typowe problemy. Szczegółowe przygotowanie stacji krok po kroku:
[`windows-setup.md`](windows-setup.md).

## 1. Co robi narzędzie

`mxnb` zastępuje Mendix Native Mobile Builder. Z projektu Mendix tworzy projekt natywny Androida (native-template),
buduje APK przez Gradle i opcjonalnie go podpisuje. Całość to jedno polecenie:

```bash
npx mxnb run -c C:\dev\mxnbtest\build-config.json
```

Budowanie przechodzi przez 11 kroków. Każdy można wznowić (`--from <krok>`). Kroki 3–7 przygotowują projekt
natywny w katalogu pośrednim (`<workDir>\.mxnb\stage`), krok 8 przenosi do katalogu roboczego tylko zmiany:

| Nr  | Krok          | Co robi                                                                                         | Czas (orientacyjnie)              |
| --- | ------------- | ----------------------------------------------------------------------------------------------- | --------------------------------- |
| 1   | `preflight`   | sprawdza Node, MxBuild, JDK, Android SDK, licencje, miejsce na dysku, katalog roboczy           | < 1 s                             |
| 2   | `signing`     | decyzja o podpisie i sprawdzenie keystore oraz haseł (przed długimi krokami)                    | 1–2 s                             |
| 3   | `template`    | pobiera najnowszy zgodny native-template (cache w `%LOCALAPPDATA%\mxnb`)                        | kilka s                           |
| 4   | `mxbuild`     | uruchamia MxBuild i kopiuje bundle JavaScript (albo używa gotowego – `skipMxBuild`)             | kilka min / < 1 s                 |
| 5   | `native-deps` | dopisuje natywne zależności widgetów i akcji JavaScript                                         | < 1 s                             |
| 6   | `assets`      | ikony, ekran startowy, czcionki                                                                 | < 1 s                             |
| 7   | `configure`   | `config.json`, `npm install` (pomijany bez zmian), `native-mobile-toolkit configure`            | ok. 1–3 min / kilka s             |
| 8   | `sync`        | kopiuje do `workDir` tylko pliki nowe i zmienione, usuwa zbędne; wyniki Gradle zostają          | kilka s                           |
| 9   | `gradle`      | `gradlew.bat assembleAppstoreRelease` (opcjonalnie debug, AAB)                                  | pierwszy 22–63 min, kolejne 3–5 min |
| 10  | `sign`        | `zipalign` + `apksigner` (APK), `jarsigner` (AAB)                                               | kilka s                           |
| 11  | `dist`        | katalog wynikowy, sumy kontrolne, raport                                                        | < 1 s                             |

## 2. Wymagania

| Składnik            | Wersja                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------- |
| System              | Windows 10/11 x64 (build), Linux – tylko testy                                           |
| Node.js             | ≥ 22.13 (22 LTS lub 24 LTS)                                                              |
| Git                 | dowolna aktualna                                                                         |
| Mendix Studio Pro   | zgodna z projektem (np. 11.17) – MxBuild; niepotrzebny przy `skipMxBuild`                |
| JDK dla Gradle      | 17 lub 21 (np. Eclipse Temurin)                                                          |
| JDK dla MxBuild     | wersja wymagana przez projekt Mendix (ustawienie Java w App Settings)                    |
| Android SDK         | `platforms;android-37`, `build-tools;37.0.0`, `ndk;27.3.13750724`, `platform-tools`, CMake 3.22.1 |
| Miejsce na dysku    | min. 10 GB wolnego (zalecane ≥ 25 GB) na dysku katalogu roboczego                        |
| Długie ścieżki      | zalecane włączenie `LongPathsEnabled` (pkt 3.4)                                          |

## 3. Instalacja i przygotowanie stacji (raz)

Pełna instrukcja z oczekiwanymi wynikami: [`windows-setup.md`](windows-setup.md). Skrót:

### 3.1 Narzędzie

```bash
git clone <adres repozytorium> C:\DEV\github\AIRepo
```

```bash
cd C:\DEV\github\AIRepo\tools\mx-native-builder
```

```bash
npm install
```

```bash
npx mxnb --version
```

Aktualizacja do nowszej wersji: `git pull`, a potem `npm install`.

### 3.2 Zmienne środowiskowe (na stałe)

```bash
setx ANDROID_HOME "C:\DEV\Sdk"
```

`JAVA_HOME` nie jest wymagane, jeśli w konfiguracji podasz `javaHome.gradle` (i `javaHome.mxbuild`). Po `setx`
otwórz **nowe** okno.

### 3.3 Komponenty Android SDK

```bash
"%ANDROID_HOME%\cmdline-tools\latest\bin\sdkmanager.bat" "platforms;android-37" "build-tools;37.0.0" "ndk;27.3.13750724" "platform-tools" "cmake;3.22.1"
```

```bash
"%ANDROID_HOME%\cmdline-tools\latest\bin\sdkmanager.bat" --licenses
```

### 3.4 Długie ścieżki Windows

W PowerShell **jako administrator** (raz, potem ponowne uruchomienie komputera):

```powershell
New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force
```

Niezależnie od tego katalog roboczy (`workDir`) trzymaj krótki, np. `C:\dev\mxnb\MojaApka`.

### 3.5 Okno administratora

Jeśli build musi działać w oknie administratora, pamiętaj, że to okno może działać na **innym koncie** Windows. Wtedy
`%LOCALAPPDATA%`, `%TEMP%`, cache Gradle (`%USERPROFILE%\.gradle`) i ustawienia `setx` są osobne. Wszystkie kroki
(instalacja, `setx`, budowanie) wykonuj w tym samym typie okna. Szczegóły: [`windows-setup.md`](windows-setup.md),
sekcja „Okno administratora”.

## 4. Konfiguracja – `build-config.json`

### 4.1 Utworzenie

Kreator zadaje pytania w kolejności ekranów Native Mobile Builder (Enter przyjmuje wartość w `[nawiasach]`):

```bash
npx mxnb init -c C:\dev\mxnb\build-config.json
```

Można też skopiować [`examples/build-config.example.json`](../examples/build-config.example.json) i poprawić. Ścieżki
w pliku zapisuj z `/` albo podwójnym `\\` (pojedynczy `\` psuje JSON). Ścieżki względne liczone są od katalogu pliku
konfiguracji.

### 4.2 Przykład (minimalny, sprawdzony na Windows)

```json
{
  "configVersion": 1,
  "mendix": {
    "projectFile": "C:/DEV/github/AIRepo/MendixProject/AIAppMobile.mpr",
    "skipMxBuild": false
  },
  "javaHome": {
    "mxbuild": "C:/Program Files/Eclipse Adoptium/jdk-21.0.2.13-hotspot",
    "gradle": "C:/Program Files/Eclipse Adoptium/jdk-21.0.2.13-hotspot"
  },
  "androidHome": "C:/DEV/Sdk",
  "workDir": "C:/dev/mxnb/AIAppMobile",
  "outputDir": "C:/dev/mxnb/dist",
  "app": {
    "appName": "AIAppMobile",
    "appIdentifier": "myapp.aiappmobile",
    "appVersion": "1.1.1",
    "buildNumber": 1,
    "runtimeUrl": "https://aiappmobile-test.mendixcloud.com/",
    "orientation": { "portrait": true, "landscape": true }
  },
  "signing": {
    "mode": "sign",
    "keystore": "C:/keystores/aiappmobile.jks",
    "alias": "aiappmobile"
  }
}
```

### 4.3 Pola

**Wymagane** są sekcje `mendix` (z `projectFile`) i `app` (z polami oznaczonymi *).

| Pole                           | Co wpisać                                                                                                   | Domyślnie                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `mendix.projectFile` *         | ścieżka do pliku `.mpr`                                                                                      | –                                            |
| `mendix.mxbuild`               | ścieżka do `mxbuild.exe`                                                                                     | autodetekcja w `C:\Program Files\Mendix\<wersja>\modeler` |
| `mendix.skipMxBuild`           | `true` – nie uruchamiaj MxBuild, użyj gotowego `deployment\native\bundle` (np. po „Configure locally”)      | `false`                                      |
| `javaHome.mxbuild`             | katalog JDK dla MxBuild                                                                                      | `JAVA_HOME`                                  |
| `javaHome.gradle`              | katalog JDK 17 lub 21 dla Gradle                                                                             | `JAVA_HOME`                                  |
| `androidHome`                  | katalog Android SDK                                                                                          | `ANDROID_HOME` / `ANDROID_SDK_ROOT`          |
| `workDir`                      | katalog roboczy projektu natywnego – **krótka ścieżka**, bez spacji                                          | `%USERPROFILE%\mxnb\<appName>`               |
| `outputDir`                    | katalog wynikowy                                                                                             | `dist` (obok pliku konfiguracji)             |
| `templateVersion`              | wymuszona wersja native-template, np. `v21.0.1`                                                              | najnowsza zgodna z wersją Mendix             |
| `aab`                          | `true` – buduj też Android App Bundle (Google Play)                                                         | `false`                                      |
| `debugApk`                     | `true` – buduj też `debug.apk` (jedyna wersja łącząca się z runtime po `http://`)                            | `false`                                      |
| `architectures`                | architektury procesora w APK, np. `["arm64-v8a"]` albo `["arm64-v8a", "x86_64"]` – patrz pkt 5.5           | wszystkie 4                                  |
| `app.appName` *                | nazwa aplikacji (pod ikoną)                                                                                  | –                                            |
| `app.appIdentifier` *          | identyfikator aplikacji, np. `pl.firma.aplikacja` – po publikacji **nie zmieniaj**                           | –                                            |
| `app.appVersion` *             | wersja dla użytkownika (`versionName`), `X.Y.Z`                                                              | –                                            |
| `app.buildNumber` *            | numer builda (`versionCode`), liczba ≥ 1, rosnąca z każdym wydaniem                                          | –                                            |
| `app.runtimeUrl` *             | adres aplikacji Mendix (środowiska), **`https://`** dla wersji release                                       | –                                            |
| `app.bundleName`               | `{ "main": …, "dev": … }`                                                                                    | `<appName>` / `<appName>Dev`                 |
| `app.deviceTarget`             | `{ "phone": true, "tablet": false }`                                                                         | telefon                                      |
| `app.orientation`              | `{ "portrait": true, "landscape": false }`                                                                   | pionowo                                      |
| `app.hermesEnabled`            | silnik JavaScript Hermes                                                                                     | `true`                                       |
| `app.cookieEncryptionEnabled`  | szyfrowanie ciasteczek                                                                                       | `false`                                      |
| `app.permissions`              | lista uprawnień Androida                                                                                     | domyślna lista Native Mobile Builder         |
| `app.capabilities`             | capabilities (format `config.json` native-template); `pushNotifications` włącza automatycznie `localNotifications` (jak builder) | wszystkie wyłączone                          |
| `assets.icon` / `assets.iconsDir` | ikona PNG ≥ 1024×1024 albo katalog z gotowymi ikonami                                                     | ikona domyślna buildera                      |
| `assets.splash` / `assets.splashDir` | obraz ekranu startowego PNG albo katalog z gotowymi                                                    | domyślny buildera                            |
| `assets.fonts`                 | pliki `.ttf` / `.otf`                                                                                        | brak                                         |
| `assets.firebaseAndroid`       | plik `google-services.json` z konsoli Firebase – **wymagany** przy `pushNotifications` / `crashlytics`; musi zawierać aplikację o identyfikatorze `app.appIdentifier`; włącza `firebaseAndroid` | –                                            |
| `signing.mode`                 | `sign` / `unsigned` / `ask` (pkt 6)                                                                          | `ask`                                        |
| `signing.keystore`             | plik keystore `.jks` / `.keystore`                                                                           | –                                            |
| `signing.alias`                | alias klucza w keystore                                                                                      | –                                            |

Hasła do keystore **nigdy** nie trafiają do pliku konfiguracji (pkt 6).

## 5. Budowanie

### 5.1 Polecenia

```bash
npx mxnb run -c C:\dev\mxnb\build-config.json
```

| Opcja                 | Działanie                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `-c, --config <plik>` | plik konfiguracji (domyślnie `build-config.json` w bieżącym katalogu)                              |
| `--from <krok>`       | wznów od kroku (np. `--from gradle` po poprawce, bez ponownego MxBuild i `npm install`)            |
| `--dry-run`           | pokaż kroki bez wykonywania                                                                        |
| `--clean`             | zacznij od pustego katalogu roboczego (także pełny `npm install`)                                  |
| `--sign` / `--unsigned` | podpisz / nie podpisuj (nadpisuje `signing.mode`)                                                |
| `--aab`               | zbuduj też `.aab`                                                                                  |
| `--debug`             | zbuduj też `debug.apk`                                                                             |
| `--arch <lista>`      | architektury, np. `--arch arm64-v8a` lub `--arch arm64-v8a,x86_64` (nadpisuje `architectures`)    |
| `--bump`              | zwiększ `app.buildNumber` o 1 i zapisz w konfiguracji (tylko pełny build, bez `--from`)           |
| `--strict-version`    | błąd zamiast ostrzeżenia, gdy numer builda nie jest większy od ostatnio zbudowanego               |
| `-h, --help`, `-v, --version` | pomoc, wersja                                                                              |

### 5.2 Typowe scenariusze

| Chcę…                                             | Polecenie                                                    |
| ------------------------------------------------- | ------------------------------------------------------------ |
| zbudować nowe wydanie z kolejnym numerem          | `npx mxnb run -c <plik> --bump`                              |
| szybko sprawdzić, czy się buduje (bez podpisu)    | `npx mxnb run -c <plik> --unsigned`                          |
| ponowić po błędzie Gradle                         | `npx mxnb run -c <plik> --from gradle`                       |
| tylko ponownie podpisać zbudowany APK             | `npx mxnb run -c <plik> --from sign`                         |
| plik do Google Play                               | `npx mxnb run -c <plik> --aab --bump`                        |
| wersję do testów z lokalnym runtime (`http://`)   | `npx mxnb run -c <plik> --debug`                             |
| zacząć od zera (np. po zmianie wersji szablonu)   | `npx mxnb run -c <plik> --clean`                             |
| szybki build tylko na nowsze telefony            | `npx mxnb run -c <plik> --arch arm64-v8a`                    |
| build na telefon i emulator na PC                 | `npx mxnb run -c <plik> --arch arm64-v8a,x86_64`             |

**Kolejne buildy są szybsze.** Katalog `node_modules` zostaje między buildami, a `npm install` jest pomijany, gdy
od ostatniej udanej instalacji nie zmieniły się `package.json` (szablon + zależności natywne widgetów, akcji JS
i capabilities), `package-lock.json`, `.npmrc`, łatki (`patches\`) ani wersja Node. W logu widać wtedy
„npm install pominięty…”, a w `build-report.json` pole `build.npmInstall` = `"skipped"` (`"done"` przy instalacji).
Nowy widget z zależnościami natywnymi, zmiana capabilities czy nowa wersja szablonu → instalacja wykona się sama.
Gdy `node_modules` wydaje się uszkodzony – `--clean`.

**Build przyrostowy (krok `sync`).** Projekt natywny jest za każdym razem generowany od nowa, ale w katalogu
pośrednim `<workDir>\.mxnb\stage`. Do katalogu roboczego trafiają tylko pliki nowe i o innej zawartości, a pliki,
których już nie ma, są usuwane. Niezmienione pliki i wyniki Gradle (`android\app\build`, `.cxx`, `.gradle`) zostają,
więc Gradle nie kompiluje ponownie kodu C++. W logu widać listę zmian, np. `Zmienione pliki: 3, nowe: 0, usunięte: 0`
albo `Projekt bez zmian`, a w `build-report.json` pole `build.sync`. Zmierzone na AIAppMobile (Windows):

| Sytuacja                                             | Gradle      | Cały build (z MxBuild) |
| ---------------------------------------------------- | ----------- | ---------------------- |
| pierwszy build / `--clean`, 4 architektury           | ok. 63 min  | ok. 69 min             |
| pierwszy build / `--clean`, tylko `arm64-v8a`        | ok. 22 min  | ok. 27 min             |
| kolejny build, 4 architektury                        | ok. 5 min   | ok. 9 min              |
| kolejny build po zmianie w modelu, `arm64-v8a`       | ok. 3 min   | ok. 6 min              |

Przed T3.8 kolejny build trwał prawie tyle co pierwszy (ok. 52 min), bo wyniki Gradle były kasowane.

Pełne odtworzenie (z usunięciem wyników Gradle) następuje samo przy pierwszym buildzie, po zmianie wersji szablonu
native-template lub mxnb, a także przy `--clean`. Zwykłe `mxnb run` jest więc bezpieczne po każdej zmianie –
`--from` nie jest potrzebne, żeby build był szybki.

### 5.3 Wyniki

Katalog `<outputDir>\<appName>\<appVersion>-b<buildNumber>\`, np. `dist\AIAppMobile\1.1.1-b2\`:

| Plik                                         | Kiedy                                                       |
| -------------------------------------------- | ----------------------------------------------------------- |
| `release-unsigned.apk`                       | zawsze                                                      |
| `release-signed.apk`                         | z podpisem – **ten plik instaluje się / dystrybuuje**       |
| `debug.apk`                                  | z `--debug` / `debugApk`                                    |
| `release-unsigned.aab`, `release-signed.aab` | z `--aab`                                                   |
| `checksums.sha256`                           | sumy SHA-256 plików                                         |
| `build-report.json`                          | raport: wersje, zależności natywne, podpis, czasy kroków    |
| `build.log`                                  | dziennik tego uruchomienia                                  |

Pełny dziennik wszystkich uruchomień: `<outputDir>\build.log`. Ponowny build tej samej wersji nadpisuje katalog i
usuwa pliki, których to uruchomienie nie wytworzyło (np. podpisany APK po buildzie `--unsigned`).

### 5.4 Numer builda

`app.buildNumber` to `versionCode` – Google Play przyjmie tylko numer większy od już wgranego. Narzędzie pamięta
ostatnio zbudowany numer na tej stacji (`%LOCALAPPDATA%\mxnb\build-numbers.json`) i ostrzega, gdy nowy nie jest
większy. Najprościej: każde wydanie z `--bump`.


### 5.5 Architektury procesora (`architectures`, `--arch`)

Gradle kompiluje kod natywny (C++ React Native i bibliotek, np. reanimated, op-sqlite) osobno dla każdej
architektury. Domyślnie – jak Native Mobile Builder – dla czterech, co jest główną przyczyną długiego pierwszego
buildu i dużego APK.

| Architektura   | Urządzenia                                                                    |
| -------------- | ----------------------------------------------------------------------------- |
| `arm64-v8a`    | telefony i tablety z Androidem z ostatnich lat (64-bitowe) – **prawie wszystkie** |
| `armeabi-v7a`  | starsze lub najtańsze urządzenia 32-bitowe                                    |
| `x86_64`       | emulator Android Studio na komputerze z Windows (Intel/AMD)                   |
| `x86`          | stare emulatory 32-bitowe                                                     |

Można wybrać jedną lub kilka, w pliku konfiguracji (`"architectures": ["arm64-v8a", "x86_64"]`), w kreatorze
`mxnb init` albo jednorazowo opcją `--arch arm64-v8a,x86_64`. Mniej architektur = krótszy build i mniejszy APK.
**APK bez danej architektury nie zainstaluje się** na urządzeniu, które tylko ją obsługuje (Android zgłosi
niezgodność). Wybór jest w logu („Architektury: …”) i w `build-report.json` (`build.architectures`).

Typowe wybory:

| Sytuacja                                                           | `architectures`                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------ |
| aplikacja firmowa na współczesne telefony (najszybszy build)       | `["arm64-v8a"]`                                        |
| jak wyżej + testy na emulatorze Android Studio                     | `["arm64-v8a", "x86_64"]`                              |
| w firmie są też starsze telefony 32-bitowe                         | `["arm64-v8a", "armeabi-v7a"]`                         |
| nie wiadomo, na jakie urządzenia trafi aplikacja (jak dotąd)       | pole pominięte = wszystkie cztery                      |

Architekturę konkretnego telefonu sprawdzisz po podłączeniu go kablem (z włączonym debugowaniem USB):

```cmd
"%ANDROID_HOME%\platform-tools\adb.exe" shell getprop ro.product.cpu.abilist
```

Wynik, np. `arm64-v8a,armeabi-v7a,armeabi`, to lista architektur, które telefon obsługuje – APK musi zawierać co
najmniej jedną z nich. Telefon z `arm64-v8a` na liście uruchomi APK zbudowany tylko dla `arm64-v8a`.

Zmiana listy architektur działa od razu. Gradle dobuduje tylko architektury, których jeszcze nie kompilował
(wyniki pozostałych zostają w katalogu roboczym).

## 6. Podpis

1. Keystore (raz, przechowuj bezpiecznie – utrata klucza = brak możliwości aktualizacji aplikacji w sklepie):

   ```bash
   keytool -genkeypair -keystore C:\keystores\aiappmobile.jks -alias aiappmobile -keyalg RSA -keysize 2048 -validity 10000
   ```

2. W konfiguracji: `"signing": { "mode": "sign", "keystore": "C:/keystores/aiappmobile.jks", "alias": "aiappmobile" }`.
3. Hasła **tylko w bieżącym oknie** (nie `setx` – zapisuje jawny tekst w rejestrze):

   ```bash
   set "MXNB_KEYSTORE_PASS=…"
   ```

   ```bash
   set "MXNB_KEY_PASS=…"
   ```

   `MXNB_KEY_PASS` można pominąć, gdy hasło klucza jest takie samo jak keystore. Bez zmiennych narzędzie zapyta o
   hasła w terminalu (menu: podaj hasła / bez podpisu / przerwij); w trybie nieinteraktywnym zakończy się błędem.

| `signing.mode` | Działanie                                                                    |
| -------------- | ---------------------------------------------------------------------------- |
| `sign`         | podpisz; brak haseł → menu (terminal) albo błąd                              |
| `ask`          | jak `sign`; bez `keystore`/`alias` w konfiguracji → bez podpisu z ostrzeżeniem |
| `unsigned`     | bez podpisu                                                                  |

Keystore i hasła są sprawdzane w kroku 2 – złe hasło wychodzi po kilku sekundach, nie po 40 minutach. Hasła są
maskowane w konsoli i dziennikach. Sprawdzenie podpisu:

```bash
"%ANDROID_HOME%\build-tools\37.0.0\apksigner.bat" verify -v --print-certs <katalog wyników>\release-signed.apk
```

## 7. Ważne uwagi

- **`http://` w `runtimeUrl`** – Android blokuje nieszyfrowany ruch: wersja release się nie połączy. Do testów z
  lokalnym runtime użyj `--debug` i `debug.apk`; do wydania – adres `https://`.
- **Pierwszy build** pobiera zależności Gradle i kompiluje kod C++ dla 4 architektur – 30–65 min (z `--arch
  arm64-v8a` ok. 25 min). Kolejne buildy trwają ok. 6–9 min (pkt 5.2, „Build przyrostowy”).
- **Nie edytuj ręcznie** katalogu roboczego – każdy build przywraca w nim pliki projektu natywnego z katalogu
  pośredniego. Zmiany wprowadzaj w konfiguracji albo w projekcie Mendix.
- **Proxy firmowe:** ustaw `HTTPS_PROXY` i `NODE_USE_ENV_PROXY=1` (Node 24 albo 22.21+).

## 8. Problemy i rozwiązania

Komunikat błędu narzędzia zawsze podaje krok, przyczynę i podpowiedź. Pełne wyjście Gradle jest w `build.log`.
Po usunięciu przyczyny wznów od kroku, który padł (`--from <krok>`).

| Objaw                                                                                  | Przyczyna i rozwiązanie                                                                                                                                                     |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sprawdzenie środowiska: „Miejsce na dysku” – błąd (< 10 GB)                            | zwolnij miejsce: stare `system-images` emulatorów (`sdkmanager --uninstall …`), nieużywane AVD (`avdmanager delete avd -n …`), stare wersje w `%USERPROFILE%\.gradle\caches` i `wrapper\dists`, „Oczyszczanie dysku” |
| Gradle: `No space left on device`                                                      | jw.; potem `--from gradle`                                                                                                                                                  |
| Sprawdzenie środowiska: brak komponentu SDK (`platforms;android-37` itp.)              | zainstaluj (pkt 3.3); sprawdź `androidHome` / `ANDROID_HOME`                                                                                                                |
| „Licencje SDK” – niezaakceptowane                                                      | `sdkmanager --licenses`                                                                                                                                                     |
| „JDK dla Gradle” – błąd / ostrzeżenie                                                  | ustaw `javaHome.gradle` na JDK 17 lub 21                                                                                                                                    |
| „Długie ścieżki (LongPathsEnabled)” – ostrzeżenie, błędy „Filename longer than 260”    | pkt 3.4 + krótki `workDir`                                                                                                                                                  |
| Node.js – „wymagana wersja ≥ 22.13.0”                                                  | zaktualizuj Node, nowe okno, `npm install`                                                                                                                                  |
| „Nie można wznowić od kroku …: wcześniejsze kroki nie zostały ukończone”               | katalog roboczy usunięty lub inny `workDir` – uruchom bez `--from`                                                                                                          |
| „brak katalogu pośredniego … uruchom mxnb run bez --from”                               | pierwszy build po aktualizacji mxnb (lub po usunięciu `.mxnb\stage`) – uruchom bez `--from`                                                                                 |
| Gradle: dziwne błędy po zmianach, których nie da się wyjaśnić                          | `--clean` – pełny build od zera (usuwa też wyniki Gradle)                                                                                                                    |
| Podpis: „nieprawidłowe hasło keystore” / „nie ma aliasu” / „nieprawidłowe hasło klucza” / „nie znaleziono pliku keystore” | popraw `MXNB_KEYSTORE_PASS`, `signing.alias`, `MXNB_KEY_PASS`, `signing.keystore`; zmienne ustaw w tym samym oknie |
| Ostrzeżenie: „numer builda N nie jest większy od ostatnio zbudowanego”                 | przy wydaniu użyj `--bump`; przy testach można zignorować                                                                                                                   |
| `--bump wymaga pełnego buildu`                                                          | uruchom bez `--from`                                                                                                                                                        |
| Gradle: błąd kompilacji C++ / brak nagłówków `…Spec.h`, `Props.h`                      | `git pull` (narzędzie wymusza `--no-configure-on-demand`), potem `--from gradle`; gdy nadal – `--clean`                                                                      |
| CMake: „build.ninja still dirty after 100 tries”                                        | katalog roboczy w `%TEMP%` lub ścieżce z nietypowymi znakami – ustaw `workDir` na krótką ścieżkę, np. `C:\dev\mxnb\…`                                                       |
| `'keytool' is not recognized…`                                                          | JDK nie w `PATH` – [`windows-setup.md`](windows-setup.md), krok 3                                                                                                           |
| Ustawienia / pliki „zniknęły” po zmianie okna                                          | okno administratora działa na innym koncie (pkt 3.5)                                                                                                                        |
| Zmienne ustawione `set …` „znikają”                                                    | działają tylko w bieżącym oknie – ustaw ponownie                                                                                                                            |
| MxBuild: „Packaging iOS/Android failed”, w logu Metro „Failed to get the SHA-1 for …\\deployment\\native\\index.js” | ścieżka projektu z inną wielkością liter niż na dysku (np. `C:\\dev` zamiast `C:\\DEV`) – narzędzie od wersji z 2026-12-08 poprawia ją samo; w starszej wpisz ścieżkę dokładnie jak na dysku |
| Po „BUILD FAILED” MxBuild program „wisi”                                               | procesy poboczne MxBuild (watchman, demon Gradle) trzymały wyjście – poprawione 2026-12-08 (`git pull`)                                                                        |
| Krzaczki zamiast polskich znaków przy `type build-report.json`                         | `cmd` w stronie kodowej 852 – `chcp 65001` przed `type` (plik jest poprawny)                                                                                                |
| Aplikacja (release) nie łączy się z serwerem                                            | `runtimeUrl` z `http://` – użyj `https://` albo `--debug`                                                                                                                   |
| Konfiguracja: `assets.firebaseAndroid: wymagany plik google-services.json`             | włączone powiadomienia push / Crashlytics – pobierz `google-services.json` z konsoli Firebase (Project settings → Android app) i wpisz ścieżkę |
| Konfiguracja: `brak aplikacji „…” w google-services.json`                              | w projekcie Firebase dodaj aplikację Android o identyfikatorze `app.appIdentifier` i pobierz plik ponownie (inaczej Gradle zgłosi „No matching client found”) |
| Błąd JSON przy wczytaniu konfiguracji                                                  | pojedynczy `\` w ścieżce – użyj `/` lub `\\`; sprawdź przecinki                                                                                                             |
| Gradle: brak dostępu do sieci / pobierania zależności                                  | proxy firmowe – `HTTPS_PROXY`; pierwszy build wymaga internetu                                                                                                              |

### Podpowiedzi przy błędach (katalog znanych błędów)

Gdy Gradle, `npm` albo MxBuild zakończy się błędem, `mxnb` przegląda ich wyjście i pod komunikatem dopisuje
linie `Podpowiedź (<przyczyna>): <co zrobić>` (maks. 3, najważniejsza pierwsza). Rozpoznawane przyczyny
(`src/core/known-errors.js`):

| Przyczyna | Przykładowy fragment wyjścia | Krok |
| --- | --- | --- |
| brak miejsca na dysku | `No space left on device`, `ENOSPC` | wszystkie |
| niezaakceptowane licencje Android SDK | `some licences have not been accepted` | gradle |
| brak NDK / CMake | `[CXX1101] NDK at … did not have a source.properties`, `[CXX1300] CMake '3.22.1' was not found` | gradle |
| za długie ścieżki | `Filename longer than 260 characters`, `ENAMETOOLONG` | wszystkie |
| pętla CMake | `build.ninja' still dirty after 100 tries` | gradle |
| brak plików codegen | `fatal error: '…Spec.h' file not found` | gradle |
| niewłaściwa wersja JDK | `Unsupported class file major version 69`, `UnsupportedClassVersionError` | gradle, mxbuild |
| za mało pamięci Javy | `Java heap space`, `OutOfMemoryError` | gradle, mxbuild |
| konflikt wersji npm | `npm error code ERESOLVE` | configure |
| certyfikat proxy firmowego | `SELF_SIGNED_CERT_IN_CHAIN`, `PKIX path building failed` | configure, gradle |
| brak sieci / proxy | `ETIMEDOUT`, `ENOTFOUND`, `Could not resolve all files`, `Could not GET` | configure, gradle |
| plik zablokowany | `EBUSY`, `being used by another process`, `Unable to delete directory` | wszystkie |
| błędy w modelu Mendix | błędy `CE…` z MxBuild | mxbuild |
| brak .NET dla MxBuild | `You must install or update .NET` | mxbuild |
| Metro „SHA-1” | `Failed to get the SHA-1 for` | mxbuild |

Nowy powtarzający się błąd? Zgłoś fragment `build.log` – dopiszemy go do katalogu (z testem).

Gdy problem nie pasuje do tabeli: zachowaj `<outputDir>\build.log` i `build-report.json` – są potrzebne do diagnozy.
