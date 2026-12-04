# M0 – rozpoznanie działania Native Mobile Builder 1.0.147

Materiał źródłowy:

- `MendixProject/` – projekt Mendix **11.17.0** (`_MetaData` w `AIAppMobile.mpr`), z którego builder wygenerował projekt natywny,
- katalog główny repozytorium – wynik buildera (native-template **v21.0.1**, „golden”),
- `mendix/native-template` (tag `v21.0.1`), `@mendix/native-mobile-toolkit@1.0.127`, `mendix/widgets-tools`.

---

## Odkrycie dodatkowe: builder trzyma swoją konfigurację w projekcie Mendix

`MendixProject/nativemobile/` zawiera:

| Plik | Zawartość |
|---|---|
| `nativemobile/.config` | JSON, `configVersion: 5`. Sekcja `configurations.Default` = prawie 1:1 `config.json` szablonu (appName, appIdentifier, bundleName, runtimeUrl, orientation, deviceTarget, permissions, capabilities, hermesEnabled, buildNumber). Dodatkowo: `icons`, `splashScreens`, `fonts` (ścieżki do PNG), `usesGitHub`, `usesAppCenter`, puste `androidCertificates`/`iOSCertificates`. |
| `nativemobile/assets/icons/*.png` | 25 wygenerowanych ikon (identyczne z `assets/icons` w golden) |
| `nativemobile/assets/splashScreens/*.png` | 6 ekranów startowych |

Różnice `.config` → `config.json`: w `.config` **brak `appVersion`** i `cookieEncryptionEnabled`, `buildNumber` jest stringiem (`"2"`, a w `config.json` `1` – wartość z ostatniego „Configure locally” vs. późniejsza edycja). `configVersion` w `config.json` = 2 (format toolkitu).

**Wniosek dla narzędzia:** dodajemy polecenie `mxnb import` – utworzenie `build-config.json` z istniejącego `nativemobile/.config` (+ użycie gotowych PNG z `nativemobile/assets`). Projekty już skonfigurowane w builderze nie wymagają ponownego wypełniania formularza. Wersja aplikacji (`appVersion`) musi pochodzić z naszej konfiguracji / CLI.

---

## T0.1 – źródło natywnych zależności ✅ (z jednym punktem do potwierdzenia)

**Mechanizm:** MxBuild z `--native-packager` sam wylicza zależności **używanych** elementów i zapisuje je w `deployment/native/`:

```
deployment/native/widgets/<Widget>.json       {"nativeDependencies": {"pakiet": "wersja"}}
deployment/native/widgets/dependencies.json   licencje (NIE są to natywne zależności – pomijać)
deployment/native/widgets/node_modules/...    kopie JS modułów widgetów (nie dotyczy szablonu)
deployment/native/javascript-actions/         akcje JS użyte w natywnych nanoflow (tu: pusty, tylko .keep)
```

Dowód na AIAppMobile:

- w `deployment/native/widgets/` jest tylko `IntroScreen.json` z `async-storage 2.2.0` i `react-native-device-info 15.0.2` → **dokładnie** zawartość `.native_dependencies` w golden,
- projekt ma ~50 natywnych `.mpk` w `widgets/` (m.in. Maps, BarcodeScanner, Notifications z zależnościami natywnymi) – **nie** trafiły do `.native_dependencies`, bo nie są używane na stronach natywnych. Czytanie `.mpk` dałoby więc zły (za szeroki) wynik,
- akcje JS deklarują zależności w `javascriptsource/<moduł>/actions/<Akcja>.json` (`{"nativeDependencies": {...}}`, np. `Geocode.json` → `react-native-geocoder`), ale żadna nie jest użyta w natywnej nanoflow (bundle nie zawiera ich nazw, `deployment/native/nanoflows` ma 2 pliki z modułu NativeMobile) i żadna nie trafiła do wyniku.

**Algorytm:**

1. Uruchom MxBuild (`--native-packager`).
2. Zbierz `nativeDependencies` ze wszystkich `deployment/native/widgets/*.json` z wyjątkiem `dependencies.json`.
3. Zbierz `nativeDependencies` z akcji JS użytych natywnie (format w `deployment/native/javascript-actions/` – **do potwierdzenia**, patrz niżej).
4. Dodaj zależności włączonych capabilities z `.mx/known_dependencies.json` szablonu (push → `@react-native-firebase/app` + `messaging`, crashlytics → `@react-native-firebase/crashlytics`, maps → `react-native-maps`, local notifications → `react-native-notify-kit`).
5. Scal; ta sama paczka w różnych wersjach → błąd z listą źródeł.
6. Zapisz `.native_dependencies` (JSON, wcięcie 4 spacje) i dopisz brakujące pakiety do `dependencies` w `package.json`, sortując klucze alfabetycznie (tak robi builder).

`.dependencies` w golden = `{}` – plik tworzony przez builder, bez treści w tym projekcie.

**Do potwierdzenia na Windows (5 min):** dodać do dowolnej natywnej nanoflow akcję `SetStorageItemString` (NanoflowCommons), uruchomić MxBuild i sprawdzić, co pojawia się w `deployment/native/javascript-actions/` (oczekiwane: plik akcji + JSON z `nativeDependencies`). Środowisko chmurowe nie ma dostępu do `cdn.mendix.com`, więc MxBuild nie da się tu uruchomić.

---

## T0.2 – ikony i ekrany startowe ✅

Pełna specyfikacja: [`resources/assets/spec.json`](../resources/assets/spec.json), manifesty skopiowane z golden do `resources/assets/{icons,splash}.{android,ios}.json` (nazwy pliku źródłowego `title` → `directory/filename` dla Androida, `size/idiom/scale` dla iOS).

Pomiary:

- **Android, ikony:** `mipmap-{m,h,xh,xxh,xxxh}dpi` = 48/72/96/144/192 px, RGBA.
  - `ic_launcher` – pełny kwadrat (alfa 255 w rogach),
  - `ic_launcher_round` – **ta sama grafika** (średnia różnica RGB wewnątrz koła = 0) z **maską koła o średnicy = bok obrazka**, wygładzona krawędź (alfa 0 w rogach).
- **iOS, ikony:** 15 plików, 20–1024 px, **RGB bez kanału alfa** (App Store odrzuca ikony z przezroczystością) – przy generowaniu spłaszczać na tło.
- Skalowanie z `appstore@1x.png` (1024) filtrem Lanczos daje 192 px z średnią różnicą 0,25/255 względem pliku buildera → builder skaluje z jednego źródła 1024×1024 filtrem wysokiej jakości.
- **Android, splash:** `drawable-{h,xh,xxh}dpi/splash.png` = 720×1281, 960×1708, 1440×2562 (bazowo 480×854 × 1,5/2/3).
- **iOS, splash:** 640×960, 750×1334, 1242×2208.
- Proporcje splash Android (~0,562) i iOS @1x (0,667) są różne → przy jednym źródle builder musi przycinać/dopasowywać. Projekt testowy ma domyślny jednolity niebieski splash (`rgb(0,134,217)`), więc **sposobu dopasowania (cover vs. contain + tło) nie da się z niego odczytać** – do sprawdzenia na projekcie z własnym obrazkiem splash. Domyślnie przyjmujemy `cover` (wypełnienie z przycięciem, centrowane).

---

## T0.3 – podział pracy builder vs. toolkit ✅

Eksperyment: czysty `native-template v21.0.1` + `config.json`, `assets/` i `.native_dependencies` z golden → `native-mobile-toolkit configure` → porównanie z golden (`diff -r`, bez różnic końców linii).

**Android – toolkit odtwarza wszystko**, co builder zmienia w plikach natywnych: `build.gradle` (applicationId, versionName, versionCode), `AndroidManifest.xml` (main i dev: uprawnienia, orientacja, `supports-screens`), `strings.xml`, `res/raw/runtime_url`, `res/raw/native_dependencies.json`, ikony `mipmap-*` i `drawable-hdpi/splash.png`, `capabilities.android.json`. Zero różnic.

**Narzędzie musi samo zrobić (różnice po samym toolkicie):**

| Element | Co zrobić |
|---|---|
| `android/app/src/main/assets/index.android.bundle` | skopiować z `deployment/native/bundle/android/assets/` (bez `.map`) |
| `android/app/src/main/res/drawable-*/node_modules_*.png`, `res/raw/keep.xml` | skopiować z `deployment/native/bundle/android/res/` |
| `ios/Bundle/index.ios.bundle`, `ios/Bundle/assets/` | skopiować z `deployment/native/bundle/iOS/` (bez `.map`) |
| `.template_version` | zapisać tag, np. `v21.0.1` (bez nowej linii) |
| `.dependencies` | zapisać `{}` (zgodność z builderem) |
| `.native_dependencies` | wg T0.1 |
| `config.json`, `assets/` | wg T1.12 / T1.13 |
| `package.json` | dopisanie zależności natywnych + sortowanie `dependencies` alfabetycznie |
| `.mx/known_dependencies.json` | builder go **usuwa** po odczycie – nie występuje w golden |

**Różnice tylko po stronie iOS** (niepotrzebne w v1, zapisane na przyszłość):

- `config.xcconfig`: builder dopisuje `HERMES_ENABLED = YES` i escapuje końcowy `/` w `RUNTIME_URL` (`http:\/\/localhost:8080\/`); toolkit 1.0.127 zostawia `/` nieescapowany,
- `Info.plist`: builder dopisuje `FirebaseMessagingAutoInitEnabled=false` i `FirebaseAppDelegateProxyEnabled=false`,
- `Podfile`: kosmetyka (wcięcie, puste linie),
- `project.pbxproj`: losowe identyfikatory obiektów dla `native_dependencies.json` (różne przy każdym uruchomieniu – porównywać z normalizacją).

**Pułapka:** toolkit wymaga pakietu `fs-extra`, którego **nie deklaruje** w zależnościach – działa tylko z `node_modules` szablonu. Toolkit uruchamiamy więc zawsze po `npm install` w katalogu szablonu (`npm run configure`), nigdy samodzielnie.

Otwarte: skąd builder bierze `mendixnative.cookieEncryption` w `gradle.properties` (w golden `false` = wartość domyślna szablonu, więc nie widać, czy builder to zmienia). Do sprawdzenia przy `cookieEncryptionEnabled: true`.

---

## T0.4 – wymagania środowiska ✅ (dwie pozycje do potwierdzenia)

Szczegóły: [`docs/requirements.md`](requirements.md), dane dla preflight: [`resources/requirements.json`](../resources/requirements.json).
