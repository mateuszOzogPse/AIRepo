# Checklista testu na urządzeniu (T2.8)

Cel: APK zbudowane przez `mxnb` (podpisane `release-signed.apk` i `debug.apk` – ten z `--debug`) instalują się i działają na
Androidzie 10+ tak samo jak aplikacja z Native Mobile Builder. Wykonuje użytkownik na Windows (PowerShell),
wyniki i zrzuty ekranu → `handoff.md` (sekcja „Dziennik M2”, T2.8).

## Przygotowanie

| #   | Krok                                                                                                                                                                                                                                                                                                                                                                                                                                      | Oczekiwane                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| P1  | Telefon lub emulator z **Androidem 10 (API 29) lub nowszym**; na telefonie włączone „Opcje programisty” → „Debugowanie USB”.                                                                                                                                                                                                                                                                                                              | `adb devices` pokazuje urządzenie ze stanem `device`.            |
| P2  | **Runtime osiągalny z urządzenia.** Wersja release blokuje `http://` (brak `usesCleartextTraffic` – tylko wariant debug go ma). Dla `release-signed.apk` ustaw w `build-config.json` `app.runtimeUrl` na środowisko **https** (np. testowe w Mendix Cloud) i zbuduj z `--bump`. Dla `debug.apk` z `http://localhost:8080/` uruchom aplikację lokalnie w Studio Pro i przekieruj port: `adb reverse tcp:8080 tcp:8080`. | Adres runtime otwiera się w przeglądarce na urządzeniu.          |
| P3  | Build: `npx mxnb run -c C:\mxnb\test\build-config.json --sign` (hasła w `$env:MXNB_KEYSTORE_PASS`).                                                                                                                                                                                                                                                                                                                                       | Katalog `<outputDir>\<app>\<wersja>-b<build>\` z oboma APK.      |
| P4  | `$d = "<outputDir>\AIAppMobile\<wersja>-b<build>"`; `$adb = "$env:ANDROID_HOME\platform-tools\adb.exe"`                                                                                                                                                                                                                                                                                                                                   | –                                                                |

## A. Podpisany APK (`release-signed.apk`)

`debug.apk` i `release-signed.apk` mają ten sam `applicationId`, ale różne podpisy (klucz debug vs. klucz release)
– przed instalacją drugiego trzeba odinstalować pierwszy (inaczej `INSTALL_FAILED_UPDATE_INCOMPATIBLE`).

| #   | Krok                                                                                                                       | Oczekiwane                                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | `& $adb uninstall <appIdentifier>` (błąd „not installed” jest OK), potem `& $adb install "$d\release-signed.apk"`          | `Success`                                                                                                                                      |
| A2  | `& $adb shell dumpsys package <appIdentifier> \| Select-String "versionName\|versionCode\|minSdk\|targetSdk"`              | `versionName` = `app.appVersion`, `versionCode` = `app.buildNumber`, `minSdk=29`, `targetSdk=36`                                               |
| A3  | Ikona w szufladzie aplikacji (zrzut ekranu)                                                                                | Ikona z `assets.icon` (lub domyślna Mendix), na launcherach z okrągłymi ikonami – wersja okrągła bez białych rogów                             |
| A4  | Nazwa pod ikoną                                                                                                            | `app.bundleName.main` (domyślnie `app.appName`)                                                                                                |
| A5  | Uruchomienie – ekran startowy (zrzut ekranu)                                                                               | Splash z `assets.splash` (lub domyślny niebieski), bez zniekształceń; zapisać, czy obraz jest przycięty czy z tłem (otwarty punkt T0.2)         |
| A6  | Połączenie z runtime                                                                                                       | Strona startowa aplikacji Mendix, bez komunikatu o braku połączenia                                                                            |
| A7  | Logowanie użytkownikiem testowym, wylogowanie, ponowne uruchomienie aplikacji                                              | Logowanie działa; po restarcie sesja zgodna z ustawieniami aplikacji                                                                           |
| A8  | Funkcja używająca **aparatu** (np. skaner/zdjęcie, jeśli jest w aplikacji)                                                 | Systemowe pytanie o uprawnienie aparatu, po zgodzie podgląd działa                                                                             |
| A9  | Funkcja używająca **lokalizacji**                                                                                          | Pytanie o lokalizację (dokładna/przybliżona), po zgodzie wartość pojawia się w aplikacji                                                       |
| A10 | Obrót urządzenia                                                                                                           | Zgodnie z `app.orientation` (tylko pion / pion i poziom)                                                                                       |
| A11 | `& $adb logcat -d -s ReactNativeJS:V AndroidRuntime:E \| Select-Object -Last 50`                                           | Brak `FATAL EXCEPTION`; ostrzeżenia JS opisać                                                                                                  |

## B. Debug APK (`debug.apk`, build z `--debug`)

| #   | Krok                                                                                                       | Oczekiwane                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| B1  | `& $adb uninstall <appIdentifier>`, `& $adb install "$d\debug.apk"`                                        | `Success`                                                                                                          |
| B2  | `& $adb reverse tcp:8080 tcp:8080` (gdy runtime lokalny), uruchomienie                                     | Aplikacja startuje i łączy się z runtime; zapisać, czy wariant debug szuka serwera Metro (czerwony ekran „Unable to load script”) – wtedy opisać, Metro nie jest częścią procesu |
| B3  | Potrząśnięcie telefonem / `& $adb shell input keyevent 82`                                                 | Menu deweloperskie React Native (tylko debug)                                                                      |

## C. Porównanie z Native Mobile Builder (opcjonalnie, jeśli jest APK zbudowany starym narzędziem)

| #   | Krok                                                                                                                          | Oczekiwane                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| C1  | `& "$env:ANDROID_HOME\build-tools\37.0.0\aapt2.exe" dump badging <apk>` dla obu APK, porównać `package`, `sdkVersion`, `uses-permission`, `application-label` | Te same wartości (poza `versionCode`/`versionName`) |

## Wynik

Do `handoff.md` (T2.8): model urządzenia i wersja Androida, wynik każdego punktu (✅ / ❌ + opis), zrzuty ekranu
A3, A5, A6 (np. w katalogu `docs/e2e/` – bez danych osobowych i adresów wewnętrznych), wersja `mxnb` i ścieżka
katalogu wynikowego.
