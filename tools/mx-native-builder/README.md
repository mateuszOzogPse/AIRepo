# mx-native-builder (`mxnb`)

Narzędzie wiersza poleceń zastępujące Mendix Native Mobile Builder: z projektu Mendix generuje projekt
natywny (native-template), buduje APK Androida przez Gradle i opcjonalnie go podpisuje.

> Stan: wczesna wersja rozwojowa (M1). Polecenia `init` i `run` nie są jeszcze zaimplementowane.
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

## Rozwój

```bash
npm test              # testy jednostkowe (node:test)
npm run lint          # ESLint
npm run format:check  # Prettier
```

Struktura: `src/core` – rdzeń (bez zależności od konsoli, emituje zdarzenia postępu; w v2 użyje go GUI),
`src/cli` – cienka warstwa wiersza poleceń, `bin/mxnb.js` – punkt wejścia, `resources/` – dane
(specyfikacja ikon, wymagania środowiska), `test/unit` – testy.
