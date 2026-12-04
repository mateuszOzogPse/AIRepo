# AIRepo – mx-native-builder

Budujemy narzędzie **mx-native-builder** (`tools/mx-native-builder`, CLI `mxnb`), które zastępuje Mendix Native Mobile Builder 1.0.147:
z projektu Mendix generuje projekt natywny (native-template), buduje APK przez Gradle i opcjonalnie podpisuje.

Język komunikacji z użytkownikiem: **polski**. Komunikaty narzędzia i dokumentacja: po polsku.

## Zacznij tutaj (nowa sesja)

1. Przeczytaj `tools/mx-native-builder/docs/handoff.md` – aktualny stan, otwarte pytania, następny krok.
2. Plan zadań ze statusami i kryteriami akceptacji: `tools/mx-native-builder/docs/plan.md`.
3. Podjęte decyzje (nie podważaj bez pytania użytkownika): `tools/mx-native-builder/docs/decisions.md`.
4. Wyniki rozpoznania M0 (jak działa builder Mendixa): `tools/mx-native-builder/docs/research.md`, wymagania środowiska: `tools/mx-native-builder/docs/requirements.md`.

## Układ repozytorium

| Ścieżka | Co to jest |
|---|---|
| `/` (android, ios, assets, config.json, …) | **Projekt referencyjny („golden”)** – wynik Native Mobile Builder 1.0.147 dla AIAppMobile, native-template v21.0.1. Nie modyfikować. Zostanie przeniesiony do `tools/mx-native-builder/test/golden/AIAppMobile` (T1.2, zaakceptowane – D13). |
| `MendixProject/` | Projekt Mendix 11.17.0 (`AIAppMobile.mpr`), z którego powstał golden. Zawiera `nativemobile/.config` (konfiguracja buildera) i `deployment/native/` (wynik MxBuild). Nie modyfikować. |
| `tools/mx-native-builder/` | Nasze narzędzie (Node.js). |

## Zasady pracy

- Po każdym zakończonym zadaniu z planu: zaktualizuj status w `docs/plan.md`, dopisz zmiany do `docs/handoff.md`, commit + push.
- Każda nowa decyzja użytkownika → wpis w `docs/decisions.md`.
- Commity po polsku, opisowe, jedno zadanie = jeden lub kilka commitów z identyfikatorem zadania (np. `T1.3: ...`).
- Nie tworzyć pull requestów bez prośby użytkownika.
- Środowisko chmurowe: brak dostępu do `cdn.mendix.com` (nie da się pobrać MxBuild), brak Windows. Kroki wymagające Windows/MxBuild weryfikuje użytkownik – przygotuj mu dokładną instrukcję.
- Sekrety (hasła keystore) nigdy w plikach, logach ani commitach.

## Przydatne do odtworzenia rozpoznania

- Szablon: `git clone --depth 1 --branch v21.0.1 https://github.com/mendix/native-template.git`
- Toolkit: `npm pack @mendix/native-mobile-toolkit@1.0.127` (wymaga `fs-extra` z `node_modules` szablonu)
- Generowanie natywnych zależności widgetów: `mendix/widgets-tools`, `packages/pluggable-widgets-tools/configs/rollup-plugin-collect-dependencies.mjs`
