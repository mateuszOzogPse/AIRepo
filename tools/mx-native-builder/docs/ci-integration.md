# Integracja `mxnb` z pipeline Mendixa (T3.6 – rozpoznanie)

Stan: 2026-12-08 · rozpoznanie zakończone, **decyzje podjęte (D22–D25, pkt 13)** – projekt rozwiązania: Mendix Pipelines → GitHub Actions.

**Cel:** po commicie w projekcie Mendix automatycznie powstaje podpisana aplikacja Android (APK) dla danego środowiska
(test / akceptacja / produkcja), zbudowana z **tej samej rewizji modelu**, która działa na serwerze tego środowiska.

Źródła (dokumentacja Mendix, stan z listopada 2026): [Mendix Pipelines](https://docs.mendix.com/developerportal/deploy/mendix-pipelines/),
[kroki POST/GET](https://docs.mendix.com/developerportal/deploy/configuring-post-get-request-steps/),
[release notes Pipelines](https://docs.mendix.com/releasenotes/developer-portal/mendix-pipelines/),
[Webhooks](https://docs.mendix.com/developerportal/deploy/webhooks/),
[Team Server](https://docs.mendix.com/developerportal/repository/team-server/),
[Build API](https://docs.mendix.com/apidocs-mxsdk/apidocs/build-api/), [MxBuild](https://docs.mendix.com/refguide/mxbuild/),
[wymagania systemowe](https://docs.mendix.com/refguide/system-requirements/), [instalacja Studio Pro](https://docs.mendix.com/refguide/install/).

## 1. Podsumowanie

- **Mendix nie buduje aplikacji natywnych w chmurze** – żadne API ani krok Pipelines nie tworzy APK. Bundle JavaScript
  tworzy MxBuild z `--native-packager` lokalnie, a APK – Gradle. Potrzebny jest więc **własny agent Windows** z `mxnb`.
- **Mendix Pipelines nie uruchamia własnych skryptów**, ale od 14.05.2026 ma kroki **POST Request** i **GET Request**:
  po kroku `Deploy` może wywołać API zewnętrznego CI (Azure DevOps / GitHub Actions / Jenkins), przekazać gałąź i
  rewizję, a potem odpytywać status builda mobilnego (do 3 h). To najlepsze dostępne połączenie „commit → wdrożenie →
  APK dla tego środowiska”.
- **Webhooki** Mendix Cloud (`teamserver.push`, `package.uploaded`) to alternatywa bez Pipelines, ale nie ma zdarzenia
  „wdrożono na środowisko”, a `package.uploaded` nie zawiera rewizji.
- Narzędzie jest **prawie gotowe do CI**: tryb nieinteraktywny, hasła ze zmiennych, kody wyjścia i raport już są.
  Brakuje głównie: **konfiguracji per środowisko**, **nadpisywania pól z linii poleceń** (numer builda, ścieżki),
  rozróżnialnych **kodów wyjścia** i **metadanych CI w raporcie** (pkt 10).
- Rekomendacja (pkt 9): **etap 1** – pipeline w zewnętrznym CI na własnym agencie Windows, uruchamiany ręcznie z
  parametrami (środowisko, rewizja); **etap 2** – automatyczne wyzwalanie krokiem POST z Mendix Pipelines po `Deploy`.

## 2. Mendix Pipelines (Portal)

| Cecha | Stan |
|---|---|
| Dostępność | tylko **licencjonowane** aplikacje na Mendix Cloud, Mendix on Kubernetes lub Mendix on Azure |
| Wyzwalacze | `Teamserver push (Git)` z wyrażeniem gałęzi (`main`, `*`, `main*`, `*main`; wielkość liter ma znaczenie; jedna pipeline na wyrażenie), `Recurring schedule` (UTC), `Manual` |
| Kroki | `Start Pipeline`, `Checkout`, `Build`, `Publish`, `Deploy`, `Promote Package`, `Create Backup` (tylko Mendix Cloud), `Start/Stop Environment`, `Unit Test`, `Maia Best Practice Recommender`, **`POST Request`**, **`GET Request`** |
| Własny skrypt / build | **brak** – jedyna droga do zewnętrznych systemów to POST/GET |
| Limit | 3 h łącznego czasu wykonania przebiegu |
| Uprawnienia | użytkownik pipeline potrzebuje klucza API i PAT (`mx:deployment:write`, `mx:modelrepository:repo:read`, `mx:modelrepository:write`, `mx:webhook:read`, `mx:webhook:write`) |
| API | Mendix Pipelines API (od 09.2024) – start przebiegu i odczyt statusu z zewnątrz |

**POST Request** (wysyła raz, bez ponowień): `Request URL` (z `{{zmiennymi}}`), do 5 nagłówków (np.
`Authorization: Bearer {{CI_Token}}`), treść (np. JSON), warunek sukcesu jako wyrażenie `jq` na odpowiedzi JSON, do 3
wartości wyciągniętych z odpowiedzi (`{{POST_Request.Output_1}}` – np. identyfikator przebiegu CI).

**GET Request** (polling): opóźnienie 0–10800 s, interwał 5–300 s, czas trwania 0–10800 s; warunek sukcesu i warunek
porażki (`jq`), do 3 wartości wyjściowych. Dzięki temu pipeline Mendixa **czeka na build mobilny i pokazuje jego
wynik** w Portalu.

**Zmienne:** własne (sekrety jako zmienne pipeline – np. token do CI), wyjścia kroków (`{{Build.DeploymentPackage}}`),
wbudowane `{{Mendix.ProjectId}}`, `{{Mendix.TriggerType}}`, `{{Mendix.Branch}}` i `{{Mendix.Revision}}` (dwie ostatnie
tylko przy wyzwalaczu `Teamserver push`). Mendix **nie waliduje** nagłówków, JSON ani wyrażeń – trzeba je przetestować
wcześniej (Postman / Bruno / `curl`).

Przykładowa pipeline „test”:

```
Start Pipeline (Teamserver push, gałąź: main)
 → Checkout → Build → Deploy (środowisko Test)
 → POST Request  : start builda mobilnego w CI (env=test, rewizja={{Mendix.Revision}})  → Output_1 = id przebiegu
 → GET Request   : status przebiegu {{POST_Request.Output_1}} co 60 s, maks. 90 min (sukces / porażka wg jq)
```

Kolejność „najpierw `Deploy`, potem APK” gwarantuje, że aplikacja mobilna powstaje z tej samej rewizji, która działa na
serwerze środowiska (bundle i runtime powinny pochodzić z jednego modelu).

**Wady:** wymaga licencjonowanej aplikacji i Pipelines; API CI musi być osiągalne z internetu (dla Azure DevOps i
GitHub – są; agent łączy się do nich wychodząco, więc może stać w sieci firmowej; Jenkins w sieci firmowej wymaga
wystawienia na zewnątrz); token do CI przechowywany w Portalu Mendix; przy pollingu wynik widać dopiero po zakończeniu.

## 3. Webhooki Mendix Cloud i Team Server (Git)

Konfiguracja per aplikacja: Portal → aplikacja → **Webhooks** → New Webhook (nazwa, URL, sekret walidacji,
zdarzenia, **własne nagłówki** – także `Authorization`; wartości nagłówków nie da się później edytować). Tylko
licencjonowane aplikacje na Mendix Cloud / Mendix on Kubernetes.

| Zdarzenie | `eventType` | Ważne pola | Uwagi |
|---|---|---|---|
| Teamserver push (Git) | `teamserver.push` | `branchName`, `after` (hash ostatniego commita), `commits[]` (autor, `mendixVersion`, opis) | każdy push – także zmiany, które nie trafią na żadne środowisko |
| Package upload | `package.uploaded` | `name` (np. `main-0.0.19.62e3d711.mda`), `modelVersion`, `runtimeVersion` | brak gałęzi i pełnego hasha – identyfikator paczki przez Build API (`Retrieve Packages`) |
| Alerts | – | – | nieprzydatne tutaj |

Brak zdarzenia „wdrożenie na środowisko”.

**Bezpieczeństwo:** nagłówki `webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<base64>`; podpis =
HMAC-SHA256 z `"{webhook-id}.{webhook-timestamp}.{surowa treść}"` kluczem = sekret walidacji (porównanie w stałym
czasie, odrzucanie starych znaczników czasu). Adresy źródłowe: `18.194.214.35`, `3.64.82.159`, `52.59.169.126`.
Mendix ponawia przy błędnej odpowiedzi (liczba prób nieopisana).

**Odbiór:** treść webhooka ma stały format Mendixa, więc nie da się nią bezpośrednio wywołać API, które wymaga
własnego formatu (GitHub `repository_dispatch` / `workflow_dispatch`). Możliwości:

- **Azure DevOps – „Incoming WebHook” service connection** – przyjmuje dowolny JSON i udostępnia jego pola w
  pipeline YAML (np. `branchName`, `after`). Weryfikacja sekretu w Azure DevOps używa innego schematu niż Mendix
  (nagłówek z HMAC-SHA1), więc podpisu Mendixa **nie sprawdzi** – zostaje nieznany URL + własny nagłówek.
- **Jenkins – Generic Webhook Trigger** (wtyczka) – JSONPath do pól, token w nagłówku; Jenkins musi być osiągalny z
  adresów Mendixa.
- **Mały przekaźnik** (np. Azure Function / serwis w DMZ): sprawdza podpis HMAC, filtruje gałąź, wywołuje API CI.
  Najbezpieczniejsze, ale to dodatkowy komponent do utrzymania.

Ryzyko podrobionego wywołania jest ograniczone: CI i tak klonuje wyłącznie z Team Servera własnym PAT, więc najwyżej
zbuduje istniejącą rewizję – ale może zająć agenta.

**Team Server (Git):** `https://git.api.mendix.com/<AppID>.git`, użytkownik `pat` (lub login Mendix), hasło = PAT
z zakresem z grupy *Model Repository* (`mx:modelrepository:repo:read` – do potwierdzenia, że wystarcza do klonu).
Uwaga z dokumentacji: klon zrobiony zwykłym `git` **nie jest wspierany do otwierania w Studio Pro** – dla MxBuild w
CI nie ma to znaczenia (tak robią też oficjalne buildpacki), ale tego klonu nie należy otwierać w Studio Pro.
PAT nie umieszczać w URL (trafia do `.git/config` i logów) – lepiej
`git -c http.extraHeader="Authorization: Basic <base64(pat:PAT)>" clone …` ze zmiennej sekretnej.

## 4. Zewnętrzne CI z agentem Windows

Wspólny przebieg zadania (niezależnie od systemu CI):

1. Klon Team Servera z `--depth 1` dla rewizji z parametru (bez PAT w URL).
2. Wersja Mendix z `.mpr` (`mxnb` już ją czyta) → MxBuild: Studio Pro zainstalowane na agencie **albo** paczka
   `https://cdn.mendix.com/runtime/win-mxbuild-<wersja>.tar.gz` w cache agenta (wymaga dostępu do `cdn.mendix.com`
   i .NET 10; czy paczka zawiera native packager – **do weryfikacji**, pkt 11/V1).
3. Keystore z sejfu CI do katalogu tymczasowego, hasła do `MXNB_KEYSTORE_PASS` / `MXNB_KEY_PASS` tylko dla tego kroku.
4. `npx mxnb run -c <konfiguracja> --env <środowisko> --set app.buildNumber=<licznik CI> --sign` (opcje `--env`,
   `--set` – do dodania, pkt 10). Bez TTY narzędzie już teraz nie pyta – brak haseł = błąd, nigdy cichy build bez podpisu (D10).
5. Publikacja `dist\<app>\<wersja>-b<build>\` jako artefakt CI; `build-report.json` + `build.log` zawsze (także po błędzie).
6. Sprzątanie: usunięcie keystore z katalogu tymczasowego (krok „zawsze”).

| | Azure DevOps | GitHub Actions | Jenkins |
|---|---|---|---|
| Agent | self-hosted Windows (połączenie wychodzące) | self-hosted runner Windows (wychodzące) | węzeł Windows (JNLP/SSH) |
| Repozytorium Mendix | zwykły `git` w skrypcie (YAML nie obsługuje „Other Git” jako źródła z wyzwalaczem) | zwykły `git` w skrypcie | wtyczka Git (obsługuje dowolny serwer, także polling SCM) |
| Wyzwolenie z Mendixa | REST `POST …/_apis/pipelines/{id}/runs` (Pipelines POST) lub Incoming WebHook | `POST …/actions/workflows/{id}/dispatches` (Pipelines POST; odczyt id przebiegu – do sprawdzenia) | `buildWithParameters` + token / Generic Webhook Trigger |
| Status dla GET Request | `GET …/runs/{runId}` → `state`, `result` (JSON) | `GET …/actions/runs/{id}` → `status`, `conclusion` | `…/job/<x>/<n>/api/json` → `result` (najpierw kolejka → numer builda – trudniejsze) |
| Keystore | **Secure Files** (`DownloadSecureFile@1`, plik w `Agent.TempDirectory`, usuwany po zadaniu) | sekret base64 → plik w `RUNNER_TEMP`, usunięcie w kroku `if: always()` | Credentials Binding – „Secret file” |
| Hasła | grupa zmiennych powiązana z **Azure Key Vault**, jawne mapowanie `env:` tylko w kroku `mxnb` | `secrets` środowiska, `env:` kroku | `withCredentials` (Secret text) |
| Ochrona produkcji | Environments + approvals | Environments + required reviewers | ręczne zatwierdzenie (`input`) |
| Maskowanie w logach | sekrety maskowane automatycznie | j.w. | j.w. (Credentials Binding) |

**Zasady dla sekretów:** keystore nigdy w repozytorium Mendix ani w repozytorium narzędzia; hasła tylko jako
zmienne środowiskowe kroku (nie `setx`, nie pliki); `mxnb` dodatkowo maskuje `MXNB_KEYSTORE_PASS`, `MXNB_KEY_PASS`,
`GITHUB_TOKEN` (do dodania: lista dowolnych zmiennych do maskowania, np. PAT Mendixa – pkt 10). Hasła w `mxnb` żyją
tylko w pamięci, a do Gradle nie są przekazywane (już zaimplementowane).

## 5. Środowiska: gałąź/środowisko → konfiguracja

Pola zależne od środowiska:

| Pole | Test | Akceptacja | Produkcja | Uwagi |
|---|---|---|---|---|
| `app.runtimeUrl` | `https://app-test.mendixcloud.com/` | `https://app-accp.mendixcloud.com/` | `https://app.firma.pl/` | zawsze `https://` |
| `app.appIdentifier` | `pl.firma.app.test` | `pl.firma.app.accp` | `pl.firma.app` | osobne identyfikatory = aplikacje instalują się obok siebie |
| `app.appName` | `App TEST` | `App AKC` | `App` | odróżnienie na telefonie |
| `assets.icon` | z oznaczeniem „T” | „A” | właściwa | opcjonalnie |
| `signing.keystore` / `alias` | wspólny keystore testowy | wspólny testowy | **osobny, produkcyjny** | klucz produkcyjny tylko w sejfie |
| `app.buildNumber` | licznik CI | licznik CI | licznik CI | rosnący per `appIdentifier` |
| `workDir` | osobny per środowisko | osobny | osobny | równoległe buildy, szybsze `--from` |

Warianty zapisu:

| Wariant | Zalety | Wady |
|---|---|---|
| A. Osobny `build-config.<env>.json` per środowisko | zero zmian w narzędziu | powielanie (uprawnienia, capabilities, zasoby) – rozjazdy |
| **B. Jeden plik z sekcją `environments` + `--env <nazwa>`** | jedna wspólna część, różnice jawne i krótkie, walidacja schematem | zmiana w narzędziu (scalanie, walidacja) |
| C. Nadpisywanie z linii poleceń `--set pole=wartość` / zmiennych `MXNB_SET_*` | wartości z CI (numer builda, ścieżki agenta) | przy wielu polach nieczytelne – uzupełnienie, nie zamiennik B |

Propozycja: **B + C** – `environments` dla wartości stałych środowiska, `--set` tylko dla wartości z CI
(`app.buildNumber`, `mendix.projectFile`, `signing.keystore` = ścieżka z Secure Files, `workDir`, `outputDir`).

**Numer builda w CI:** `--bump` zapisuje do pliku konfiguracji i pamięci stacji (`build-numbers.json`) – na agencie CI
to się nie utrwala (zmiana pliku nie wraca do repozytorium, agent może być nowy). W CI numer powinien dawać system CI
(np. licznik Azure DevOps `$[counter('app-test', 1)]`, `github.run_number`, `BUILD_NUMBER` Jenkinsa); `mxnb` zostawia
kontrolę „numer ≤ poprzedniego” jako ostrzeżenie (lub błąd przy `--strict-version`).

**Wersja (`appVersion`):** stała w konfiguracji (zmieniana świadomie przy wydaniu) albo z wersji paczki Mendix
(`Build` w Pipelines nadaje `major.minor.patch`) – do decyzji.

## 6. Publikacja wyniku

| Kanał | Format | Ocena |
|---|---|---|
| **Artefakt CI** (Azure Artifacts / artefakt przebiegu / archiwum Jenkinsa) | APK + raport + log + sumy | od razu, bez zmian w narzędziu; dostęp tylko dla zespołu |
| MDM firmowy (np. Microsoft Intune – aplikacja LOB) | APK | dobry dla aplikacji wewnętrznych; wgrywanie przez Graph API – osobny krok CI |
| Firebase App Distribution | APK lub AAB | testerzy z linkiem; wymaga projektu Firebase (dane poza firmą) |
| Google Play – ścieżka testów wewnętrznych | **AAB** (nowe aplikacje), podpis kluczem „upload” + Play App Signing | wymaga AAB → D17 (weryfikacja AAB odłożona); upload przez Play Developer API – osobny krok CI (np. Fastlane `supply` lub skrypt) |
| Google Play – „Internal app sharing” | APK lub AAB | szybkie linki dla testerów, bez przeglądu |

Rekomendacja: etap 1 – **artefakt CI** (+ ewentualnie MDM, jeśli firma go używa); Google Play dopiero po wznowieniu
D17 (AAB).

## 7. Wymagania dla agenta Windows

| Składnik | Wymaganie | Uwagi |
|---|---|---|
| System | Windows Server 2022/2025 lub Windows 11, x64 | `LongPathsEnabled = 1`, krótka ścieżka katalogu roboczego (np. `C:\a\mxnb\<env>`) |
| Konto | konto usługi agenta (nie administrator) | wszystkie cache (`%LOCALAPPDATA%\mxnb`, `%USERPROFILE%\.gradle`) na tym koncie |
| MxBuild | Studio Pro zgodne z projektem (np. 11.17) albo `win-mxbuild-<wersja>.tar.gz` | wersja musi pasować do projektu; przy kilku projektach – kilka wersji |
| .NET | .NET 10 (MxBuild ≥ 11.6.3) | instalator Studio Pro dostarcza; przy paczce tar.gz – osobno |
| JDK dla MxBuild | **25** (Mendix ≥ 11.14) | |
| JDK dla Gradle | **17 lub 21** (D18) | |
| Android SDK | `platforms;android-37`, `build-tools;37.0.0`, `ndk;27.3.13750724`, `platform-tools`, `cmake;3.22.1`, licencje zaakceptowane | jak na stacji deweloperskiej |
| Node.js | ≥ 22.13 (22/24 LTS) | |
| Git | aktualny | |
| Sieć wychodząca | `git.api.mendix.com`, `cdn.mendix.com` (paczka MxBuild), `api.github.com` + `codeload.github.com` (native-template; `GITHUB_TOKEN` przeciw limitom), `registry.npmjs.org`, `dl.google.com`, `repo.maven.apache.org`, `plugins.gradle.org`, serwer CI | przez proxy: `HTTPS_PROXY`, `NODE_USE_ENV_PROXY=1`, proxy Gradle w `gradle.properties` |
| CPU / RAM | min. 8 rdzeni, 16 GB (zalecane 32 GB) | kompilacja C++ dla 4 ABI |
| Dysk | **min. 100 GB SSD** | per build ok. 3,6 GB (`workDir`) + cache Gradle/npm (kilka–kilkanaście GB) + SDK/NDK (~10 GB) + MxBuild per wersja + artefakty (APK ok. 140 MB) |

**Czasy (zmierzone na stacji użytkownika, release, 4 ABI):** kroki 1–3 kilka s, MxBuild ok. 7 min, `configure`
(`npm install` + toolkit) ok. 1 min, Gradle **ok. 45 min przy pierwszym buildzie**; razem ok. **55 min**. Kolejne
buildy na tym samym agencie z ciepłym cache Gradle – szybciej (do zmierzenia). Agent tymczasowy (bez cache) = zawsze
pełny czas. Rekomendacja: **stały agent** z trwałym cache i osobnym `workDir` per środowisko, jeden build naraz.

## 8. Warianty integracji

| Wariant | Opis | Zalety | Wady |
|---|---|---|---|
| **W1. Ręczny / harmonogram w CI** | pipeline CI z parametrami (środowisko, gałąź/rewizja), uruchamiany przyciskiem lub nocą | najprostszy; działa bez licencji Pipelines; dobra baza dla W2/W3 | brak automatu „po commicie”; ryzyko rozjazdu rewizji z serwerem, jeśli ktoś wybierze złą |
| **W2. Mendix Pipelines → POST/GET do CI** | po `Deploy` na środowisko pipeline Mendixa startuje build mobilny i czeka na wynik | ta sama rewizja co serwer; jedno miejsce sterowania i statusu; agent może być w sieci firmowej (Azure DevOps/GitHub) | wymaga licencji i Pipelines; token CI w Portalu Mendix; limit 3 h; brak walidacji konfiguracji kroków |
| W3. Webhook → CI (bez Pipelines) | `teamserver.push` → Incoming WebHook (Azure DevOps) / Generic Webhook Trigger (Jenkins) / przekaźnik | niezależne od Pipelines; reakcja na każdy push | buduje też commity niewdrożone; brak powiązania ze środowiskiem; weryfikacja podpisu wymaga przekaźnika |
| W4. Polling repozytorium | CI co N min sprawdza gałąź na Team Serverze (Jenkins – polling SCM; inne – skrypt `git ls-remote`) | tylko ruch wychodzący – nic nie wystawiamy | opóźnienie; brak powiązania z wdrożeniem; zbędne zapytania |

## 9. Rekomendacja (zatwierdzona 2026-12-08 – D22–D25)

1. **Etap 1 – W1:** workflow **GitHub Actions** (w repozytorium narzędzia) na **stałym self-hosted runnerze Windows**,
   uruchamiany ręcznie (`workflow_dispatch`) z parametrami: środowisko, gałąź, rewizja; keystore i hasła z sekretów
   środowisk GitHub; wynik jako artefakt przebiegu.
2. **Etap 2 – W2:** w pipeline Mendix Cloud każdego środowiska po `Deploy` kroki `POST Request` (start workflow z
   `{{Mendix.Revision}}`) i `GET Request` (status) – „mobilka buduje się jak web”. Ten sam workflow co w etapie 1.
3. Konfiguracja: **osobny plik `build-config.<env>.json` per środowisko**; wartości z CI przez `--set`.
4. Publikacja: **artefakt CI**; MDM / Google Play później.

Szczegóły: pkt 13.

## 10. Potrzebne zmiany w narzędziu

| # | Zmiana | Priorytet | Opis |
|---|---|---|---|
| Z1 | ~~`--env` + sekcja `environments`~~ → pole `environment` (nazwa) w konfiguracji | 1 | D24: osobne pliki per środowisko; nazwa środowiska tylko do raportu i logu (np. `"environment": "test"`) |
| Z2 | `--set <pole>=<wartość>` (wielokrotne) | 1 | nadpisanie dowolnego pola (ścieżka z kropkami), walidacja schematem po scaleniu; w logu wartość pola (nigdy dla pól sekretnych – takich w konfiguracji nie ma) |
| Z3 | Tryb `--ci` (oraz autodetekcja zmiennej `CI` / `TF_BUILD` / `JENKINS_URL`) | 1 | zawsze nieinteraktywny (także gdy jest TTY), bez pamięci numerów stacji (lub ostrzeżenie zamiast błędu), `--bump` zabroniony (numer z CI), postęp „trwa” zamiast nadpisywanych linii |
| Z4 | Kody wyjścia wg kategorii | 1 | np. 0 sukces, 1 błąd ogólny, 2 złe opcje, 3 konfiguracja, 4 środowisko (preflight), 5 podpis/keystore, 6 MxBuild (błąd modelu), 7 Gradle, 8 przerwano/limit czasu; opis w `--help` i przewodniku |
| Z5 | Raport także po błędzie + metadane CI | 1 | `build-report.json` z `status` (`succeeded`/`failed`), `failedStep`, `exitCode`, `environment`, `source` (`branch`, `revision` – z `--set`/zmiennych CI lub `git rev-parse`), `ci` (system, id przebiegu, URL); opcjonalnie `--report <plik>` (stała ścieżka dla CI) |
| Z6 | Maskowanie dodatkowych sekretów | 1 | `MXNB_MASK_VARS=NAZWA1,NAZWA2` (np. PAT Mendixa) – wartości tych zmiennych maskowane w konsoli i `build.log` |
| Z7 | Przerwanie przez CI | 2 | obsługa `SIGTERM`/`SIGBREAK` jak Ctrl+C (zabicie drzewa procesów Gradle/MxBuild), globalny `--timeout <min>` |
| Z8 | Krótkie podsumowanie dla CI | 2 | jedna linia `MXNB_RESULT {json}` na końcu albo plik Markdown do podsumowania przebiegu (Azure DevOps `##vso[task.uploadsummary]`, GitHub `GITHUB_STEP_SUMMARY`) |
| Z9 | Wybór MxBuild wg wersji projektu | 2 | autodetekcja także w katalogu cache paczek `win-mxbuild-<wersja>` (`MXNB_MXBUILD_DIR`); pobieranie paczki – raczej w skrypcie CI niż w narzędziu |
| Z10 | Poprawka `--from dist` (`signed: false` w raporcie) | 2 | niespójność znana z handoff |
| Z11 | Workflow GitHub Actions + instrukcja Mendix Pipelines | 1 | D23: `.github/workflows/mobile-build.yml` (lub `examples/ci/`), `ci/build-config.<env>.json`, opis kroków POST/GET i instalacji runnera (pkt 13) |
| Z12 | Szybsze kolejne buildy (T3.2) | 2 | pominięcie `npm install` przy niezmienionych plikach – w CI ważniejsze niż lokalnie |
| Z13 | Publikacja (Play / MDM) | później | osobne polecenie lub krok CI; po D17 |

Nowe zależności npm **nie są potrzebne** (parsowanie opcji – `node:util`, scalanie konfiguracji – własny kod).

## 11. Do weryfikacji przez użytkownika (Windows)

**V1. Paczka MxBuild bez instalacji Studio Pro** – czy `win-mxbuild` potrafi zbudować bundle natywny.

```powershell
mkdir C:\dev\mxbuild-tgz; cd C:\dev\mxbuild-tgz
curl.exe -L -o mxbuild.tar.gz https://cdn.mendix.com/runtime/win-mxbuild-11.17.0.tar.gz
tar -xzf mxbuild.tar.gz
Get-ChildItem -Recurse -Filter mxbuild.exe | Select-Object FullName
```

Oczekiwane: plik `mxbuild.exe` (zapisz ścieżkę). Następnie w kopii konfiguracji ustaw `"mendix": { "mxbuild": "<ta ścieżka>" }`
i uruchom:

```powershell
npx mxnb run -c C:\dev\mxnb\build-config-tgz.json --unsigned
```

Oczekiwane: krok `[4/10]` kończy się „Skopiowano 40 plików” (jak ze Studio Pro). Błąd (np. brak .NET 10, brak
packagera) – wkleić komunikat.

**V2. Klon Team Servera z PAT** (PAT z zakresem `mx:modelrepository:repo:read`; hasło tylko w zmiennej sesji):

```powershell
$env:MX_PAT = Read-Host "PAT" -AsSecureString | ConvertFrom-SecureString -AsPlainText
$auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("pat:$env:MX_PAT"))
git -c "http.extraHeader=Authorization: Basic $auth" clone --depth 1 https://git.api.mendix.com/<AppID>.git C:\dev\ci-clone
```

Oczekiwane: klon bez pytania o hasło, w `C:\dev\ci-clone` plik `.mpr`; `git -C C:\dev\ci-clone config --list` **nie**
zawiera PAT. (`ConvertFrom-SecureString -AsPlainText` wymaga PowerShell 7; w Windows PowerShell 5 – `Read-Host` bez
`-AsSecureString`.)

**V3. Tryb nieinteraktywny jak w CI** (dziś, bez zmian w narzędziu):

```cmd
set "MXNB_KEYSTORE_PASS=…"
npx mxnb run -c C:\dev\mxnb\build-config.json --sign --from configure < NUL
echo %ERRORLEVEL%
```

Oczekiwane: brak pytań, podpisany APK, `0`. Ten sam test bez `MXNB_KEYSTORE_PASS` (`set MXNB_KEYSTORE_PASS=`):
błąd podpisu w kroku 2 i kod `1` (po Z4 – kod podpisu).

**V4 (jeśli aplikacja jest licencjonowana):** Portal → aplikacja → Pipelines – czy widać kroki `POST Request` /
`GET Request`; Portal → Webhooks – czy dostępne są zdarzenia `Teamserver push (Git)` i `Package upload`.

## 12. Pytania do użytkownika – odpowiedzi (2026-12-08)

| Pytanie | Odpowiedź |
|---|---|
| System CI | Mendix Cloud – domyślna pipeline Mendixa ma uruchamiać build mobilny „jak web”; odbiorcą wywołania – **GitHub Actions** (D23) |
| Wyzwalanie | **W1, potem W2** (D22) |
| Konfiguracja środowisk | **osobne pliki per środowisko** (D24) |
| Publikacja | **artefakt CI** (D25) |

Otwarte (do ustalenia przy implementacji): lista środowisk i ich `runtimeUrl`; osobne `appIdentifier` per środowisko
(zalecane); czy AIAppMobile jest licencjonowane (warunek W2 – sprawdzenie V4); gdzie postawić runner (sieć firmowa –
wystarczy ruch wychodzący do GitHub, Mendix, Google, npm).

## 13. Projekt rozwiązania: Mendix Pipelines → GitHub Actions

```
Mendix Cloud – pipeline „test”                         GitHub (repozytorium AIRepo)
┌──────────────────────────────────────┐              ┌──────────────────────────────────────────┐
│ Start (Teamserver push: main)        │              │ workflow mobile-build.yml                │
│ Checkout → Build → Deploy (Test)     │   POST       │  inputs: environment, branch, revision    │
│ POST Request ───────────────────────────────────────▶ runs-on: [self-hosted, windows, mxnb]    │
│ GET Request (co 60 s, maks. 90 min) ◀── status ─────│  environment: <env> (sekrety, approvals)  │
└──────────────────────────────────────┘              └───────────────┬──────────────────────────┘
                                                                      │ (runner łączy się wychodząco)
                                                      ┌───────────────▼──────────────────────────┐
                                                      │ runner Windows (sieć firmowa)            │
                                                      │ git clone Team Server @revision (PAT)    │
                                                      │ mxnb run -c ci/build-config.<env>.json   │
                                                      │   --set app.buildNumber=<run_number> ... │
                                                      │ upload-artifact: dist\…                  │
                                                      └──────────────────────────────────────────┘
```

**Workflow (szkic – implementacja w kolejnym zadaniu, `examples/ci/` + `.github/workflows/`):**

- `on: workflow_dispatch` z wejściami `environment` (`test`/`acc`/`prod`), `branch`, `revision` (pełny hash);
  `run-name: mobile ${{ inputs.environment }} ${{ inputs.revision }}` – po tej nazwie Mendix znajdzie przebieg.
- `concurrency: mobile-${{ inputs.environment }}` – jeden build per środowisko naraz.
- `environment: ${{ inputs.environment }}` – sekrety środowiska: `MENDIX_PAT`, `KEYSTORE_B64`, `KEYSTORE_PASS`,
  `KEY_PASS`; dla `prod` – wymagane zatwierdzenie (required reviewers).
- Kroki: klon Team Servera (`http.extraHeader`, bez PAT w URL) → keystore z base64 do `RUNNER_TEMP` →
  `npx mxnb run -c ci/build-config.<env>.json --ci --sign --set app.buildNumber=<numer> --set mendix.projectFile=<klon>\<app>.mpr --set signing.keystore=<RUNNER_TEMP>\ks.jks`
  (hasła tylko w `env:` tego kroku) → `actions/upload-artifact` (`dist`, także po błędzie: raport + log) →
  usunięcie keystore (`if: always()`).
- Numer builda: rosnący per `appIdentifier` – `github.run_number` workflow jest wspólny dla środowisk, więc też rośnie
  (luki w numeracji nie przeszkadzają Androidowi).
- Pliki `ci/build-config.<env>.json` w repozytorium (bez sekretów – tylko ścieżki, adresy i ustawienia).

**Kroki w Mendix Pipelines (per środowisko):**

| Krok | Ustawienia |
|---|---|
| `POST Request` | URL `https://api.github.com/repos/<owner>/<repo>/actions/workflows/mobile-build.yml/dispatches`; nagłówki `Authorization: Bearer {{GH_Token}}`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`; treść `{"ref":"main","inputs":{"environment":"test","branch":"{{Mendix.Branch}}","revision":"{{Mendix.Revision}}"}}`; bez warunku sukcesu (GitHub zwraca 204 bez treści) |
| `GET Request` | URL `https://api.github.com/repos/<owner>/<repo>/actions/workflows/mobile-build.yml/runs?event=workflow_dispatch&per_page=20`; te same nagłówki; opóźnienie 120 s, interwał 60 s, czas trwania 5400 s; sukces: `[.workflow_runs[] \| select(.display_title == "mobile test {{Mendix.Revision}}")][0].conclusion == "success"`; porażka: `... .conclusion` ∈ `failure`/`cancelled`/`timed_out` |

`{{GH_Token}}` – zmienna pipeline Mendixa (sekret): **fine-grained PAT** GitHub tylko do tego repozytorium, uprawnienie
*Actions: read and write* (nic więcej). Dokładne wyrażenia `jq` i to, czy API dispatch zwraca już identyfikator
przebiegu, sprawdzić w Postman/Bruno przed wpisaniem do Mendixa (Mendix ich nie waliduje) – V5.

**Bezpieczeństwo runnera:** self-hosted runner tylko w repozytorium **prywatnym** (w publicznym obcy PR mógłby
uruchomić kod na maszynie firmowej); runner na dedykowanym koncie bez uprawnień administratora; etykieta `mxnb`;
sekrety wyłącznie w GitHub Environments, maskowane w logach (GitHub + `mxnb`).

**V5. Test wywołania z Mendix (przed etapem 2)** – z PowerShell, token w zmiennej sesji:

```powershell
$env:GH_TOKEN = Read-Host "GitHub token"
$h = @{ Authorization = "Bearer $env:GH_TOKEN"; Accept = "application/vnd.github+json"; "X-GitHub-Api-Version" = "2022-11-28" }
Invoke-RestMethod -Method Post -Headers $h -Uri https://api.github.com/repos/<owner>/<repo>/actions/workflows/mobile-build.yml/dispatches -Body '{"ref":"main","inputs":{"environment":"test","branch":"main","revision":"<hash>"}}'
(Invoke-RestMethod -Headers $h -Uri "https://api.github.com/repos/<owner>/<repo>/actions/workflows/mobile-build.yml/runs?event=workflow_dispatch&per_page=5").workflow_runs | Select-Object display_title,status,conclusion
```

Oczekiwane: pierwszy wiersz bez błędu (204), w liście przebieg `mobile test <hash>` ze `status` `queued`/`in_progress`,
po zakończeniu `conclusion` = `success`.

## 14. Wariant z firmowym GitLabem (analiza dodatkowa, 2026-12-08)

Pytania użytkownika: (1) czy da się połączyć Team Server Mendixa z firmowym GitLabem (kopia / synchronizacja),
(2) czy GitLab może po commicie zbudować aplikację mobilną dla wskazanego środowiska. Źródła:
[Private Git w Studio Pro](https://docs.mendix.com/refguide/on-premises-git/), [Deploy API](https://docs.mendix.com/apidocs-mxsdk/apidocs/deploy-api/),
[GitLab – pull mirroring](https://docs.gitlab.com/user/project/repository/mirror/pull), [Pull mirroring API](https://docs.gitlab.com/api/project_pull_mirroring),
[GitLab – wyzwalanie pipeline przez API/webhook](https://docs.gitlab.com/ci/triggers), [zmienne CI/CD](https://docs.gitlab.com/ci/variables),
[chronione środowiska](https://docs.gitlab.com/ci/environments/protected_environments). Uwaga: `docs.gitlab.com` jest
zablokowane w środowisku chmurowym – informacje o GitLabie pochodzą z wyników wyszukiwania i kopii dokumentacji;
poziomy licencji sprawdzić na wersji GitLaba w firmie.

### 14.1 Połączenie Team Server ↔ GitLab

| # | Sposób | Jak działa | Licencja GitLab | Sieć | Ocena |
|---|---|---|---|---|---|
| G1 | **Pull mirroring** | GitLab sam pobiera repozytorium `https://git.api.mendix.com/<AppID>.git` (użytkownik `pat`, hasło = PAT Mendixa) co ok. 5 min (na self-managed interwał konfigurowalny) albo na żądanie (`POST /projects/:id/mirror/pull`); opcja „Trigger pipelines for mirror updates” uruchamia pipeline po każdej nowej rewizji | **Premium / Ultimate** | tylko wychodząca z GitLaba do Mendixa | najprostsze; kopia tylko do odczytu; pipeline działa z poświadczeniami osoby, która skonfigurowała mirror |
| G2 | **Harmonogram „fetch”** | zaplanowany pipeline GitLaba (np. co 10–15 min) robi `git fetch` z Team Servera i buduje, gdy jest nowa rewizja (lub wypycha ją do repozytorium GitLab) | Free | tylko wychodząca | działa w każdej licencji; własny skrypt i opóźnienie |
| G3 | **Webhook Mendixa → GitLab** | webhook `teamserver.push` na adres `…/api/v4/projects/<id>/ref/main/trigger/pipeline?token=<token>`; treść webhooka (`branchName`, `after`) jest w pliku `TRIGGER_PAYLOAD` | Free (trigger token) | **przychodząca**: GitLab musi być osiągalny z adresów Mendixa (`18.194.214.35`, `3.64.82.159`, `52.59.169.126`) | natychmiastowe; token w URL zapisany w Portalu Mendixa; buduje każdy push |
| G4 | **Mendix Pipelines → GitLab** (odpowiednik D22/W2) | krok `POST Request` na `…/api/v4/projects/<id>/trigger/pipeline` (token, `ref`, zmienne `MXNB_ENV`, `MENDIX_REVISION={{Mendix.Revision}}`), odpowiedź JSON zawiera `id` przebiegu → `GET Request` na `…/pipelines/{{POST_Request.Output_1}}` (nagłówek `PRIVATE-TOKEN`, sukces `.status == "success"`, porażka `failed`/`canceled`) | Free | **przychodząca** jak w G3 | najlepsze powiązanie z wdrożeniem; prostsze niż GitHub (API od razu zwraca identyfikator przebiegu) |
| G5 | **Przeniesienie projektu Mendix na GitLab** („Private Git” w Studio Pro) | GitLab zamiast Team Servera jako repozytorium projektu | – | – | wspierane przez Mendix, ale traci się: wdrażanie na Mendix Cloud prosto ze Studio Pro, budowanie paczek w Portalu z Team Servera, Build API, App Repository API, AQM; najpewniej także Mendix Pipelines i webhook `teamserver.push`. Wdrożenie web musiałoby iść przez GitLab CI (MxBuild → Deploy API `Upload Package` → `Transport`) – łańcuch niedokumentowany jako wspierany. **Duża zmiana procesu web – nie zalecane** |
| – | Studio Pro wypycha do dwóch zdalnych repozytoriów | ręcznie dodany drugi `remote` | – | – | niewspierane przez Mendix – odrzucone |

Odpowiedź na pytanie 1: **tak** – stała kopia przez G1 (Premium) lub G2 (Free) albo wywołanie GitLaba z Mendixa (G3/G4).
Team Server pozostaje źródłem prawdy dla Mendixa (Studio Pro, Pipelines, wdrożenia web); GitLab dostaje kopię lub
sygnał i buduje mobilkę. Do GitLaba w kopii nikt nie commituje.

### 14.2 Build mobilny w GitLab CI

**Tak** – GitLab CI z **GitLab Runnerem na Windows** (executor `shell`, PowerShell, runner jako usługa Windows, tag
np. `mxnb`) wykonuje te same kroki co workflow GitHub z pkt 13: klon/odczyt rewizji → `mxnb run -c ci/build-config.<env>.json --set …`
→ artefakt (`artifacts:` z `dist\…`, także `when: always` dla raportu i logu).

| Element | GitLab |
|---|---|
| Sekrety | zmienne CI/CD **masked + protected**; keystore jako zmienna typu **File** (zawartość base64 – binarny plik nie zmieści się jako tekst – dekodowana w jobie do katalogu tymczasowego i usuwana w `after_script`) |
| Sekrety per środowisko | zakres środowiska (`environment scope`) zmiennych na poziomie projektu – Free; na poziomie grupy – Premium |
| Zatwierdzanie produkcji | chronione środowiska i deployment approvals – **Premium / Ultimate**; w Free – job `when: manual` + chronione gałęzie |
| Wybór środowiska | z wyzwalacza: G4 – zmienna `MXNB_ENV` z kroku Mendixa; G1/G2/G3 – mapowanie gałąź → środowisko w `.gitlab-ci.yml` (`rules:`), np. `main` → `test` |
| Repozytorium narzędzia | `mxnb` i pliki `ci/build-config.<env>.json` mogą też leżeć w firmowym GitLabie (kopia repozytorium AIRepo) – wszystko w firmie |

**Pułapka „commit ≠ wdrożenie”:** przy G1/G2/G3 build mobilny startuje po commicie, a nie po wdrożeniu na serwer.
Aplikacja może więc trafić do testerów z modelem nowszym niż ten na serwerze środowiska (albo z commitem, który nigdy
nie zostanie wdrożony). To jest bezpieczne tylko wtedy, gdy Mendix Pipelines wdraża tę gałąź automatycznie na to
środowisko po każdym pushu. Inaczej trzeba użyć G4 albo wywołać GitLaba ręcznie dla rewizji, która jest wdrożona.

### 14.3 Porównanie z wariantem GitHub (D23)

| Kryterium | GitHub Actions (D23) | Firmowy GitLab |
|---|---|---|
| Gdzie są kod, konfiguracje, sekrety | GitHub (poza firmą) | w firmie |
| Wywołanie z Mendix Pipelines (W2) | tak (API publiczne) | tylko gdy GitLab jest osiągalny z internetu (lub z adresów Mendixa) |
| Status w Mendixie (GET) | wyszukiwanie przebiegu po nazwie (`display_title`) | bezpośrednio po `id` z odpowiedzi POST |
| Bez ruchu przychodzącego | tak (runner łączy się wychodząco, API GitHuba publiczne) | tak tylko dla G1/G2 (bez powiązania z wdrożeniem) |
| Zatwierdzanie produkcji | Environments (w zależności od planu) | Premium – albo job ręczny |
| Zmiany w `mxnb` (pkt 10) | te same | te same; zamiast Z11 dla GitHub – `.gitlab-ci.yml` |

### 14.4 Rekomendacja (do decyzji użytkownika)

- GitLab osiągalny z internetu (albo da się wpuścić 3 adresy Mendixa do API trigger): **G4** – Mendix Pipelines po
  `Deploy` → GitLab trigger API → GET status. Zastępuje GitHub z D23; reszta D22/D24/D25 bez zmian.
- GitLab tylko w sieci firmowej: **G1** (Premium) albo **G2** (Free) + mapowanie gałąź → środowisko, pod warunkiem
  że Mendix Pipelines wdraża tę gałąź automatycznie na to środowisko (pułapka z 14.2); ręczne uruchomienie (W1) zawsze dostępne.
- **G5 nie zalecane** (zmienia wdrożenia web i wyłącza funkcje Portalu).

Do ustalenia: GitLab self-managed czy gitlab.com, licencja (Free / Premium), osiągalność z internetu, czy można w nim
postawić runner Windows, czy przenosimy repozytorium narzędzia do GitLaba.

**V6. Test dostępu GitLaba do Team Servera** (na maszynie w sieci GitLaba/runnera, PowerShell 7):

```powershell
$pat = Read-Host "PAT Mendix" -AsSecureString | ConvertFrom-SecureString -AsPlainText
$auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("pat:$pat"))
git -c "http.extraHeader=Authorization: Basic $auth" ls-remote https://git.api.mendix.com/<AppID>.git
```

Oczekiwane: lista gałęzi z hashami (np. `<hash>  refs/heads/main`) – sieć firmowa przepuszcza ruch do Team Servera.

### 14.5 Ustalenia i sprawdzenia (2026-12-08)

Ustalone: firmowy GitLab to **GitLab Enterprise Edition 19.5.1 (self-managed)**. Wstępnie (bez wpisu do
`decisions.md`) GitLab ma zastąpić GitHub z D23.

**V7. Licencja (Free czy Premium/Ultimate)** – EE bez subskrypcji działa jak Free.
**Wynik (2026-12-08): w „Mirror direction” są Pull i Push → Premium/Ultimate – G1 (pull mirroring) możliwe.**

- Administrator: *Admin Area → Subscription* – nazwa planu.
- Bez uprawnień administratora (rola Maintainer w projekcie):
  - *Settings → Repository → Mirroring repositories* – jeśli w „Mirror direction” jest **Pull** → Premium/Ultimate (G1 możliwe); tylko **Push** → Free;
  - *Settings → CI/CD → Protected environments* – sekcja widoczna → Premium/Ultimate.

**V8. Czy GitLab jest osiągalny z internetu (warunek G3/G4)**
**Wynik (2026-12-08): nazwy GitLaba nie ma w publicznym DNS (`Resolve-DnsName … -Server 8.8.8.8` → „Nazwa DNS nie
istnieje”); z sieci firmowej API odpowiada `401`. GitLab jest tylko wewnętrzny → G3/G4 niemożliwe bez zmian po
stronie IT; zostają G1 i G6 (pkt 14.6).**

1. Nazwa w publicznym DNS (z dowolnego komputera):

   ```powershell
   Resolve-DnsName <host-gitlaba> -Server 8.8.8.8
   ```

   Oczekiwane dla G4: adres publiczny. Brak odpowiedzi albo adres prywatny (`10.*`, `172.16–31.*`, `192.168.*`) → GitLab tylko wewnętrzny.
2. Z sieci **spoza firmy** (np. telefon bez VPN / hotspot):

   ```powershell
   curl.exe -sS -o NUL -w "%{http_code}`n" https://<host-gitlaba>/api/v4/version
   ```

   Oczekiwane: `401` (serwer odpowiada, wymaga tokenu) → osiągalny. Przekroczenie czasu / błąd połączenia → nieosiągalny z internetu.
3. Z samego Mendixa (najpewniejsze, gdy aplikacja ma Pipelines – V4): pipeline z wyzwalaczem *Manual* i jednym krokiem
   `GET Request` na `https://<host-gitlaba>/api/v4/version` (polling: opóźnienie 0, interwał 5, czas 10) → *Run Manual Pipeline*;
   w logu kroku odpowiedź `401` = Mendix dociera do GitLaba; błąd połączenia = nie.
4. Gdy nieosiągalny: pytanie do działu IT/sieci – czy można udostępnić z internetu (reverse proxy / WAF) tylko
   `/api/v4/projects/<id>/trigger/pipeline` i `/api/v4/projects/<id>/pipelines/*` dla adresów `18.194.214.35`,
   `3.64.82.159`, `52.59.169.126`. Jeśli nie – G1 (Premium) lub G2 (Free).

**V9. Runner Windows**

1. *Settings → CI/CD → Runners* w projekcie: czy są runnery instancji/grupy z systemem Windows (zapytać administratora)
   i czy widoczny jest przycisk **New project runner** (wymaga roli Maintainer; administrator może go wyłączyć).
2. Komputer na runner – czy dociera do GitLaba (runner łączy się tylko wychodząco, port 443):

   ```powershell
   Test-NetConnection <host-gitlaba> -Port 443
   ```

   Oczekiwane: `TcpTestSucceeded : True`.
3. Próbna instalacja (konto bez uprawnień administratora do budowania; instalacja usługi – jako administrator):
   *New project runner* → system Windows, tag `mxnb` → skopiować token `glrt-…` (pokazywany raz; nie zapisywać w plikach).

   ```powershell
   mkdir C:\GitLab-Runner; cd C:\GitLab-Runner
   curl.exe -L -o gitlab-runner.exe https://gitlab-runner-downloads.s3.amazonaws.com/latest/binaries/gitlab-runner-windows-amd64.exe
   .\gitlab-runner.exe register --url https://<host-gitlaba> --token <glrt-…> --executor shell
   .\gitlab-runner.exe install --user ".\<konto-runnera>" --password "<hasło konta>"
   .\gitlab-runner.exe start
   ```

   Oczekiwane: runner z zieloną kropką w *Settings → CI/CD → Runners*. Próbny job w `.gitlab-ci.yml`:

   ```yaml
   test-runner:
     tags: [mxnb]
     script:
       - node -v
       - git --version
   ```

   Oczekiwane: job zielony, w logu wersje Node i Git.

Dla **G1** test V6 trzeba wykonać na **serwerze GitLaba** (to on pobiera mirror), dla G2/G4 – na komputerze runnera.

### 14.6 G6 – GitLab sprawdza, co jest wdrożone (build po wdrożeniu, tylko ruch wychodzący)

Ponieważ Mendix nie dotrze do wewnętrznego GitLaba, kierunek można odwrócić: **GitLab pyta Mendixa**, która wersja
jest wdrożona na każdym środowisku, i buduje aplikację mobilną, gdy wersja się zmieni.

```
Studio Pro ──commit──▶ Team Server ──pull mirror (G1)──▶ GitLab (kopia repozytorium)
Mendix Pipelines ──Deploy──▶ środowisko Test / Akceptacja / Produkcja
GitLab: zaplanowany pipeline co 10–15 min
   └─ Mendix Deploy API: jaka paczka jest wdrożona na <środowisku>?  (wychodząco, deploy.mendix.com)
   └─ inna niż przy ostatnim buildzie mobilnym? → rewizja z nazwy/wersji paczki (np. main-0.0.19.62e3d711 → 62e3d711)
      → checkout tej rewizji w kopii z G1 → mxnb run -c ci/build-config.<env>.json → artefakt
```

| Zalety | Wady / do sprawdzenia |
|---|---|
| APK z **tej samej rewizji, co serwer środowiska** (jak G4) | opóźnienie = interwał harmonogramu (10–15 min) + czas builda |
| wyłącznie ruch wychodzący z sieci firmowej (do `git.api.mendix.com` i `deploy.mendix.com`) | wymaga PAT Mendixa z uprawnieniem odczytu wdrożeń (`mx:deployment:read`) i uprawnienia „API Access” w aplikacji |
| działa także dla wdrożeń ręcznych z Portalu, nie tylko z Pipelines | dokładne pola odpowiedzi Deploy API (wdrożona paczka / wersja modelu) i dopasowanie skrótu hasha do pełnej rewizji – do sprawdzenia (V10) |
| adres środowiska z tego samego API (możliwa kontrola `runtimeUrl`) | status builda mobilnego widać w GitLabie, nie w Portalu Mendixa |
| G1 (pull mirroring) już dostępny – licencja Premium/Ultimate (V7) | trzeba zapamiętać „ostatnio zbudowaną wersję” per środowisko (np. zmienna lub artefakt w GitLabie) |

Wariant uproszczony: **G1 + mapowanie gałąź → środowisko** (build po każdym commicie), poprawny tylko wtedy, gdy
Mendix Pipelines wdraża tę gałąź automatycznie na to środowisko.

**V10. Odczyt wdrożonej paczki z Deploy API** (z sieci firmowej; Windows PowerShell 5 lub 7). Źródło:
[Deploy API v1](https://docs.mendix.com/apidocs-mxsdk/apidocs/deploy-api/) – `GET /api/1/apps/<AppId>/environments[/<Mode>]`
(pola `Status`, `EnvironmentId`, `Mode`, `Url`, `ModelVersion`, `MendixVersion`, `Production`) i
`GET /api/1/apps/<AppId>/environments/<Mode>/package` (`PackageId`, `Name`, `Version`, `CreationDate`, `Status`…);
nagłówek `Authorization: MxToken <PAT>`; PAT z zakresem `mx:deployment:read`; w aplikacji uprawnienie **API Access**
(Portal → Environments → Permissions). `Mode`: `Test`, `Acceptance`, `Production` albo nazwa środowiska elastycznego.

```powershell
$sec = Read-Host "PAT Mendix" -AsSecureString
$pat = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
$h = @{ Authorization = "MxToken $pat" }
Invoke-RestMethod -Headers $h https://deploy.mendix.com/api/1/apps | Format-Table AppId, Name
Invoke-RestMethod -Headers $h https://deploy.mendix.com/api/1/apps/<AppId>/environments | Format-Table Mode, Status, Url, ModelVersion
Invoke-RestMethod -Headers $h https://deploy.mendix.com/api/1/apps/<AppId>/environments/Test/package | Format-List Name, Version, PackageId, CreationDate, Status
Remove-Variable pat, sec, h
```

Oczekiwane: (1) lista aplikacji z `AppId` (poddomena, np. `aiappmobile`); (2) tabela środowisk z adresami
(`Url` = `runtimeUrl` do konfiguracji mobilnej); (3) wdrożona paczka – `Name` w postaci `<gałąź>-<wersja>.<skrót hasha>`
(np. `main-1.1.1.62e3d711`), `Status` = `Succeeded`. Skrót hasha z `Name` porównać z historią gałęzi
(`git log --oneline` w klonie) – to rewizja, z której G6 zbuduje APK. `401`/`403` → brak zakresu PAT lub uprawnienia
API Access; błąd połączenia → sieć firmowa blokuje `deploy.mendix.com`.
