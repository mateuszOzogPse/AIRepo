# Handoff – stan prac

Ostatnia aktualizacja: 2026-12-04, po zakończeniu M0.

## Gdzie jesteśmy

- ✅ **M0 (rozpoznanie) zakończone** – wyniki w `docs/research.md`, `docs/requirements.md`, `resources/`.
- ⏭️ **Następne: M1**, zaczynając od T1.1 (szkielet narzędzia). T1.2 czeka na zgodę użytkownika (P1 w `decisions.md`).
- Gałąź robocza poprzedniej sesji: `claude/brave-allen-5w50hb` (wypchnięta, niezmergowana do `main`). Nowa sesja powinna zacząć od tej gałęzi albo od `main` po jej zmergowaniu.

## Najważniejsze ustalenia z M0 (skrót)

- MxBuild (`--native-packager`) sam zapisuje natywne zależności używanych widgetów w `deployment/native/widgets/<Widget>.json`. Dla AIAppMobile: `async-storage 2.2.0`, `react-native-device-info 15.0.2` = `.native_dependencies` w golden.
- `native-mobile-toolkit configure` odtwarza **wszystkie** zmiany Androida z golden. Narzędzie robi samo tylko: kopię bundla i `res/` z MxBuild, `.template_version`, `.dependencies` (`{}`), `.native_dependencies`, `config.json`, `assets/`, sortowanie `package.json`, usunięcie `.mx/known_dependencies.json`.
- Toolkit wymaga `fs-extra` z `node_modules` szablonu → uruchamiać tylko przez `npm run configure` po `npm install`.
- Ikony: jedno źródło 1024×1024 → 25 plików (`resources/assets/spec.json`); `_round` = maska koła; iOS bez alfy.
- Builder trzyma swoją konfigurację w `MendixProject/nativemobile/.config` (brak tam `appVersion`).
- Wymagania: JDK 25 dla MxBuild, Node 24, Gradle 9.4.1, SDK 37, build-tools 37.0.0, NDK 27.3.13750724.

## Otwarte pytania do użytkownika

1. **Zgoda na T1.2** – przeniesienie golden do `tools/mx-native-builder/test/golden/AIAppMobile`?
2. **Zgoda na P2** – polecenie `mxnb import` z `nativemobile/.config`?

## Weryfikacje do wykonania przez użytkownika na Windows

1. **Akcje JS (T0.1):** dodać do natywnej nanoflow akcję `SetStorageItemString` (NanoflowCommons), uruchomić MxBuild (lub „Configure locally” w builderze) i podać, co pojawiło się w `MendixProject\deployment\native\javascript-actions\`.
2. **JDK dla Gradle (T0.4):** czy `android\gradlew.bat assembleAppstoreRelease` w golden przechodzi na JDK 25, czy wymaga JDK 17.
3. **CMake (T0.4):** czy Gradle sam pobiera CMake.
4. **Splash (T0.2):** sposób dopasowania obrazka splash (przycięcie vs tło) – wymaga projektu z własnym obrazkiem splash; na razie przyjęte `cover`.

## Ograniczenia środowiska chmurowego

- Brak dostępu do `cdn.mendix.com` → MxBuild nie do uruchomienia w chmurze.
- Brak Windows → kryteria „na Windows” weryfikuje użytkownik albo (od T3.4) GitHub Actions `windows-latest`.
- Dostępne: Node 22 (do testów jednostkowych; narzędzie docelowo Node ≥ 24), Python 3 + Pillow, dostęp do GitHub i npm.
