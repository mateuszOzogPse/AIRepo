# Wymagania środowiska (Windows, Android, Mendix 11.17)

Źródło: `native-template v21.0.1` (`android/build.gradle`, `gradle-wrapper.properties`, `gradle.properties`, `.nvmrc`, `package.json`) oraz `MendixProject/deployment/variables.gradle`.

| Składnik | Wersja | Uwagi |
|---|---|---|
| Mendix Studio Pro / MxBuild | 11.17.0 | `C:\Program Files\Mendix\11.17.0\modeler\mxbuild.exe` |
| JDK dla MxBuild | 25 | `mendixJavaVersion = 25` w projekcie (ustawienie aplikacji) |
| Node.js | 24 (`.nvmrc`) | `engines: >=18`; `.npmrc` szablonu: `legacy-peer-deps=true`. **mxnb: ≥ 22.13** (D4) |
| Gradle | 9.4.1 | z wrappera szablonu (`gradlew.bat`), pobierany automatycznie |
| JDK dla Gradle | 17 (zalecane) | kod kompilowany do Java 17 (`sourceCompatibility`, `jvmTarget`) |
| Android SDK Platform | 37 | `compileSdkVersion = 37` |
| Android target / min SDK | 36 / 29 | aplikacja działa od Androida 10 |
| Build-tools | 37.0.0 | zawiera `zipalign` i `apksigner` |
| NDK | 27.3.13750724 | React Native 0.88, nowa architektura (`newArchEnabled=true`) |
| React Native | 0.88.0 | Hermes włączony (`hermesEnabled=true`) |

Komponenty SDK do zainstalowania (`sdkmanager`):

```
platforms;android-37
build-tools;37.0.0
ndk;27.3.13750724
platform-tools
```

Dostęp sieciowy podczas buildu: `github.com`, `api.github.com` (lista wydań szablonu), `codeload.github.com` (archiwum szablonu), `raw.githubusercontent.com` (`mendix_version.json`), `objects.githubusercontent.com` (`mendix-native` z GitHub Releases), `registry.npmjs.org`, `services.gradle.org`, `dl.google.com` / `maven.google.com`, `repo.maven.apache.org`, `packages.rnd.mendix.com`.

## Do potwierdzenia na Windows

1. **JDK dla Gradle:** czy build przechodzi na JDK 25 (ten sam co dla MxBuild), czy wymaga JDK 17. Kotlin 2.2.0 z szablonu może nie obsługiwać uruchomienia na JDK 25. Narzędzie będzie miało dwa osobne ustawienia: `javaHome.mxbuild` i `javaHome.gradle`.
2. **CMake:** czy Gradle sam dociąga wymaganą wersję CMake, czy trzeba ją doinstalować (`cmake;3.x`).

Za firmowym proxy: `HTTPS_PROXY=http://proxy:port` oraz `NODE_USE_ENV_PROXY=1` (Node 24 albo 22.21+ – bez tego wbudowany `fetch` ignoruje proxy). Opcjonalnie `GITHUB_TOKEN` (podnosi limit GitHub API z 60 do 5000 zapytań/h; maskowany w logach).

## Ograniczenia Windows

- Natywny build C++ React Native jest wrażliwy na długość ścieżek – katalog roboczy krótki (np. `C:\mxnb\<app>`), zalecane `LongPathsEnabled=1` w rejestrze.
- `gradlew.bat` w szablonie ma końce linii CRLF – nie konwertować.
