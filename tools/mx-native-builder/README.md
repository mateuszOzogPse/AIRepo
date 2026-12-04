# mx-native-builder (`mxnb`)

Narzędzie wiersza poleceń zastępujące Mendix Native Mobile Builder: z projektu Mendix generuje projekt
natywny (native-template), buduje APK Androida przez Gradle i opcjonalnie go podpisuje.

> Stan: wczesna wersja rozwojowa (M1). Działa `mxnb init`; `mxnb run` wykonuje na razie tylko sprawdzenie środowiska (krok 0).
> Plan prac: [`docs/plan.md`](docs/plan.md), stan: [`docs/handoff.md`](docs/handoff.md).

## Wymagania

- Node.js ≥ 24 (Windows lub Linux),
- do budowania aplikacji: Mendix Studio Pro 11.17 (MxBuild), JDK, Android SDK – szczegóły w
  [`docs/requirements.md`](docs/requirements.md).

## Instalacja (z repozytorium)

```bash
cd tools/mx-native-builder
npm install
npx mxnb --help
```

## Polecenia

| Polecenie        | Opis                                                                        |
| ---------------- | --------------------------------------------------------------------------- |
| `mxnb init`      | Kreator tworzący `build-config.json` (pytania jak w Native Mobile Builder). |
| `mxnb run`       | Budowanie: projekt natywny → APK (opcjonalnie podpis).                      |
| `mxnb --help`    | Pomoc.                                                                      |
| `mxnb --version` | Wersja narzędzia.                                                           |

## Pierwsza konfiguracja: `mxnb init`

W katalogu projektu Mendix (tam, gdzie `.mpr`) albo z `--config <ścieżka>`:

```bash
npx mxnb init
```

Kreator zadaje pytania w kolejności ekranów Native Mobile Builder (projekt, dane aplikacji, wersja, urządzenia,
orientacja, Hermes, capabilities, uprawnienia, ikona/splash/czcionki, podpis, katalog roboczy i JDK).
Enter przyjmuje wartość domyślną w `[nawiasach]`. Hasła do keystore nie są zapisywane – podaje się je w
zmiennych `MXNB_KEYSTORE_PASS` / `MXNB_KEY_PASS`.

## Budowanie: `mxnb run`

```bash
npx mxnb run --config build-config.json
```

Krok 0 sprawdza środowisko (Node, MxBuild, JDK dla MxBuild i Gradle, Android SDK i licencje, miejsce na dysku,
katalog roboczy, długie ścieżki Windows) i dla każdego braku podaje sposób naprawy. Log: `<outputDir>/build.log`.
Opcje: `--dry-run` (pokaż kroki), `--from <krok>` (wznów), `--clean` (od zera).

## Konfiguracja (`build-config.json`)

Przykład: [`examples/build-config.example.json`](examples/build-config.example.json), schemat (podpowiedzi
w edytorze przez pole `$schema`): [`src/config/build-config.schema.json`](src/config/build-config.schema.json).
Ścieżki względne liczone są od katalogu pliku konfiguracji.

| Sekcja                                                          | Najważniejsze pola                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mendix`                                                        | `projectFile` (`.mpr`, wymagane), `mxbuild` (brak → autodetekcja), `skipMxBuild`                                                                                                                                                                                                                                                       |
| `javaHome`                                                      | `mxbuild`, `gradle` – osobne JDK (brak → `JAVA_HOME`)                                                                                                                                                                                                                                                                                  |
| `androidHome`, `workDir`, `outputDir`, `templateVersion`, `aab` | SDK, katalog roboczy (krótka ścieżka!), katalog wynikowy, wymuszona wersja szablonu, budowanie `.aab`                                                                                                                                                                                                                                  |
| `app`                                                           | `appName`, `appIdentifier` (`a.b[.c]`), `appVersion` (`X.Y.Z`), `buildNumber` (≥ 1), `runtimeUrl` – wymagane; `bundleName` (domyślnie `<appName>` / `<appName>Dev`), `deviceTarget`, `orientation`, `hermesEnabled` (`true`), `cookieEncryptionEnabled`, `permissions` (domyślna lista buildera), `capabilities` (domyślnie wyłączone) |
| `assets`                                                        | `icon` (PNG 1024×1024) lub `iconsDir`, `splash` lub `splashDir`, `fonts`                                                                                                                                                                                                                                                               |
| `signing`                                                       | `mode`: `sign` / `unsigned` / `ask` (domyślnie), `keystore`, `alias`. Hasła **tylko** w zmiennych `MXNB_KEYSTORE_PASS` / `MXNB_KEY_PASS`.                                                                                                                                                                                              |

## Rozwój

```bash
npm test              # testy jednostkowe (node:test)
npm run lint          # ESLint
npm run format:check  # Prettier
```

Struktura: `src/core` – rdzeń (bez zależności od konsoli, emituje zdarzenia postępu; w v2 użyje go GUI),
`src/cli` – cienka warstwa wiersza poleceń, `bin/mxnb.js` – punkt wejścia, `resources/` – dane
(specyfikacja ikon, wymagania środowiska), `test/unit` – testy.
