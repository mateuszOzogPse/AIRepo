import { REQUIREMENTS } from './preflight.js';

/**
 * Katalog znanych błędów (T3.1): wzorzec w wyjściu narzędzia (Gradle, npm, MxBuild) → podpowiedź po polsku.
 * Każda pozycja ma w testach przykładowy fragment logu (test/unit/known-errors.test.js).
 *
 * Pozycja: { id, title, steps?, patterns: RegExp[], hint(match, ctx) → string }.
 * `steps` – kroki, w których wzorzec ma sens (brak = wszystkie). `ctx` = { step, androidHome }.
 */

const SDKMANAGER = (ctx) =>
  ctx.androidHome
    ? `"${ctx.androidHome}\\cmdline-tools\\latest\\bin\\sdkmanager.bat"`
    : '"%ANDROID_HOME%\\cmdline-tools\\latest\\bin\\sdkmanager.bat"';

const RESUME = (step) => `mxnb run --from ${step}`;

const GRADLE_JDK = REQUIREMENTS.android.gradleJdk;
const MXBUILD_JDK = REQUIREMENTS.mendix.javaVersion;
const NDK = REQUIREMENTS.android.ndk;

export const KNOWN_ERRORS = [
  {
    id: 'disk-space',
    title: 'brak miejsca na dysku',
    patterns: [/No space left on device/i, /There is not enough space on the disk/i, /\bENOSPC\b/],
    hint: (m, ctx) =>
      'Brak miejsca na dysku w trakcie builda (kompilacja C++ wersji debug i release dla 4 architektur zajmuje ' +
      'kilkanaście GB). Zwolnij miejsce albo wskaż workDir na innym dysku, potem wznów: ' +
      `${RESUME(ctx.step ?? 'gradle')}.`,
  },
  {
    id: 'sdk-licenses',
    title: 'niezaakceptowane licencje Android SDK',
    patterns: [
      /You have not accepted the license agreements/i,
      /some licen[cs]es have not been accepted/i,
      /License for package .* not accepted/i,
    ],
    hint: (m, ctx) =>
      `Zaakceptuj licencje Android SDK: ${SDKMANAGER(ctx)} --licenses (na każde pytanie odpowiedz „y”), ` +
      `potem wznów: ${RESUME('gradle')}.`,
  },
  {
    id: 'ndk-missing',
    title: 'brak NDK',
    steps: ['gradle'],
    patterns: [
      /NDK at .* did not have a source\.properties file/i,
      /No version of NDK matched the requested version/i,
      /\[CXX1101\]/,
      /NDK not configured/i,
    ],
    hint: (m, ctx) => {
      const ver = /requested version (\d+\.\d+\.\d+)/i.exec(m.input)?.[1] ?? NDK;
      return (
        `Zainstaluj NDK ${ver}: ${SDKMANAGER(ctx)} "ndk;${ver}" (albo Android Studio → SDK Manager → SDK Tools → ` +
        `NDK (Side by side), zaznacz „Show Package Details”), potem wznów: ${RESUME('gradle')}.`
      );
    },
  },
  {
    id: 'cmake-missing',
    title: 'brak CMake',
    steps: ['gradle'],
    patterns: [
      /CMake '?([\d.]+)'? was not found/i,
      /\[CXX1300\]/,
      /\[CXX1301\]/,
      /Failed to find CMake/i,
    ],
    hint: (m, ctx) => {
      const ver = /CMake '?(\d+\.\d+\.\d+)'?/i.exec(m.input)?.[1];
      return (
        `Zainstaluj CMake${ver ? ` ${ver}` : ''} z Android SDK: ${SDKMANAGER(ctx)} "cmake;${ver ?? '<wersja z komunikatu>'}" ` +
        `(albo Android Studio → SDK Manager → SDK Tools → CMake), potem wznów: ${RESUME('gradle')}.`
      );
    },
  },
  {
    id: 'long-paths',
    title: 'za długie ścieżki',
    patterns: [
      /Filename longer than 260 characters/i,
      /The filename or extension is too long/i,
      /\bENAMETOOLONG\b/,
      /object file directory .* has \d+ characters/i,
      /exceeds the maximum (path|full path) length/i,
    ],
    hint: () =>
      'Ścieżka przekracza limit Windows (260 znaków). Włącz długie ścieżki (PowerShell jako administrator: ' +
      'New-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name LongPathsEnabled -Value 1 ' +
      '-PropertyType DWORD -Force, potem wyloguj się) i ustaw krótki workDir, np. C:\\mx\\<aplikacja>; ' +
      'wznów: mxnb run --clean.',
  },
  {
    id: 'cmake-dirty-loop',
    title: 'pętla CMake („build.ninja still dirty”)',
    steps: ['gradle'],
    patterns: [/build\.ninja' still dirty after \d+ tries/i],
    hint: () =>
      'CMake/ninja widzi te same pliki pod różnymi ścieżkami (zwykle workDir w %TEMP% albo w profilu z kropką lub ' +
      'spacją, np. C:\\Users\\Jan.Kowalski\\…, albo pliki z datą w przyszłości). Ustaw workDir poza profilem, bez ' +
      'kropek i spacji (np. C:\\mx\\<aplikacja>) i uruchom: mxnb run --clean.',
  },
  {
    id: 'codegen-headers',
    title: 'brak plików codegen React Native',
    steps: ['gradle'],
    patterns: [
      /fatal error: '?react\/renderer\/components\/[^']*\.h'? file not found/i,
      /fatal error: '?\w*Spec\.h'? file not found/i,
    ],
    hint: () =>
      'Nie wygenerowano kodu „codegen” dla części bibliotek przed kompilacją C++. mxnb wywołuje Gradle z ' +
      '--no-configure-on-demand; jeśli błąd się powtarza, usuń katalogi android\\app\\.cxx i android\\app\\build ' +
      'w workDir i wznów: mxnb run --from gradle (albo pełny build: mxnb run --clean).',
  },
  {
    id: 'jdk-version',
    title: 'niewłaściwa wersja JDK',
    patterns: [
      /Unsupported class file major version (\d+)/i,
      /UnsupportedClassVersionError.*class file version (\d+)/i,
      /Android Gradle plugin requires Java (\d+) to run/i,
      /Gradle requires JVM (\d+) or later/i,
      /error: (invalid source release|release version \d+ not supported)/i,
      /Could not determine java version/i,
    ],
    hint: (m, ctx) => {
      const major = /major version (\d+)|class file version (\d+)/i.exec(m.input);
      const used = major ? ` (użyto JDK ${Number(major[1] ?? major[2]) - 44})` : '';
      const gradle =
        `Gradle wymaga JDK ${GRADLE_JDK.accepted.join(' lub ')} – ustaw javaHome.gradle w build-config.json ` +
        `(albo zmienną MXNB_JAVA_HOME_GRADLE)`;
      const mxbuild = `MxBuild wymaga JDK ${MXBUILD_JDK} – ustaw javaHome.mxbuild`;
      if (ctx.step === 'mxbuild') return `${mxbuild}${used}, potem wznów: ${RESUME('mxbuild')}.`;
      if (ctx.step === 'gradle') return `${gradle}${used}, potem wznów: ${RESUME('gradle')}.`;
      return `${gradle}; ${mxbuild}${used}.`;
    },
  },
  {
    id: 'jvm-memory',
    title: 'za mało pamięci dla Javy (Gradle)',
    steps: ['gradle', 'mxbuild'],
    patterns: [
      /java\.lang\.OutOfMemoryError/i,
      /Java heap space/i,
      /GC overhead limit exceeded/i,
      /JVM heap space is exhausted/i,
      /OutOfMemoryError: Metaspace/i,
    ],
    hint: (m, ctx) =>
      'Proces Javy zabrakło pamięci. Zamknij inne aplikacje (Studio Pro, Android Studio, emulator) i zwiększ limit: ' +
      'w %USERPROFILE%\\.gradle\\gradle.properties dopisz org.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g ' +
      `(ustawienie użytkownika ma pierwszeństwo przed szablonem), potem wznów: ${RESUME(ctx.step ?? 'gradle')}.`,
  },
  {
    id: 'npm-eresolve',
    title: 'konflikt wersji pakietów npm (ERESOLVE)',
    steps: ['configure'],
    patterns: [
      /\bERESOLVE\b.*(could not resolve|unable to resolve)/i,
      /npm (ERR!|error) code ERESOLVE/i,
    ],
    hint: () =>
      'npm nie umie pogodzić wersji pakietów – zwykle zależność natywna widgetu lub modułu (krok native-deps, ' +
      'ostrzeżenia „zmieniam wersję”) nie pasuje do szablonu. Linie „Found:” i „Could not resolve dependency:” ' +
      'powyżej wskazują pakiety; zaktualizuj moduł/widget z Marketplace do wersji zgodnej z Mendix ' +
      `${REQUIREMENTS.mendix.studioPro}. Szablon ma w .npmrc legacy-peer-deps=true – jeśli masz globalnie ` +
      'strict-peer-deps, usuń: npm config delete strict-peer-deps. Wznów: mxnb run --from native-deps.',
  },
  {
    id: 'npm-tls',
    title: 'certyfikat proxy firmowego (npm/Node)',
    steps: ['configure', 'template'],
    patterns: [
      /SELF_SIGNED_CERT_IN_CHAIN/,
      /UNABLE_TO_GET_ISSUER_CERT_LOCALLY/,
      /unable to get local issuer certificate/i,
      /self[- ]signed certificate in certificate chain/i,
    ],
    hint: (m, ctx) =>
      'Połączenie HTTPS przechodzi przez proxy firmowe z własnym certyfikatem. Pobierz certyfikat główny firmy ' +
      '(plik .pem/.cer od działu IT) i wskaż go: npm config set cafile C:\\certs\\firma.pem oraz zmienna ' +
      `NODE_EXTRA_CA_CERTS=C:\\certs\\firma.pem; nie wyłączaj sprawdzania certyfikatów (strict-ssl=false). ` +
      `Wznów: ${RESUME(ctx.step ?? 'configure')}.`,
  },
  {
    id: 'npm-network',
    title: 'brak połączenia z rejestrem npm',
    steps: ['configure', 'template'],
    patterns: [
      /\b(ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN)\b/,
      /network request to .* failed/i,
      /npm (ERR!|error) code E(407|403)\b/,
    ],
    hint: (m, ctx) =>
      'Brak dostępu do sieci lub proxy wymaga konfiguracji. Sprawdź dostęp do: ' +
      `${REQUIREMENTS.network.slice(0, 6).join(', ')} i inne z docs/requirements.md. Za proxy: ` +
      'npm config set proxy http://<proxy>:<port> oraz npm config set https-proxy http://<proxy>:<port> ' +
      `(bez hasła w pliku). Wznów: ${RESUME(ctx.step ?? 'configure')}.`,
  },
  {
    id: 'gradle-tls',
    title: 'certyfikat proxy firmowego (Java/Gradle)',
    steps: ['gradle'],
    patterns: [
      /PKIX path building failed/i,
      /unable to find valid certification path to requested target/i,
    ],
    hint: () =>
      'Java nie ufa certyfikatowi proxy firmowego. Zaimportuj certyfikat główny firmy do JDK używanego przez Gradle ' +
      '(cmd jako administrator): "<javaHome.gradle>\\bin\\keytool.exe" -importcert -cacerts -alias firma ' +
      '-file C:\\certs\\firma.cer (hasło magazynu domyślnie „changeit”), potem wznów: mxnb run --from gradle.',
  },
  {
    id: 'gradle-network',
    title: 'Gradle nie może pobrać zależności',
    steps: ['gradle'],
    patterns: [
      /Could not resolve all (files|dependencies|artifacts)/i,
      /Could not (GET|HEAD|download) '?https?:/i,
      /Connect to .* failed: (Connection|connect) timed out/i,
      /Could not install Gradle distribution/i,
    ],
    hint: () =>
      'Gradle nie pobrał zależności (sieć, proxy albo brak wersji w repozytorium). Sprawdź dostęp do ' +
      'services.gradle.org, dl.google.com, maven.google.com, repo.maven.apache.org. Za proxy dopisz do ' +
      '%USERPROFILE%\\.gradle\\gradle.properties: systemProp.https.proxyHost=<proxy> i ' +
      'systemProp.https.proxyPort=<port> (oraz systemProp.http.*). Wznów: mxnb run --from gradle.',
  },
  {
    id: 'file-locked',
    title: 'plik zablokowany przez inny proces',
    patterns: [
      /\bEBUSY\b/,
      /EPERM: operation not permitted, (rename|unlink|rmdir)/i,
      /being used by another process/i,
      /Unable to delete (directory|file)/i,
      /Could not delete path/i,
    ],
    hint: (m, ctx) =>
      'Plik w workDir jest zablokowany (Eksplorator, edytor, emulator, antywirus albo pozostały proces java.exe / ' +
      'node.exe z poprzedniego builda). Zamknij je (Menedżer zadań), rozważ wyjątek antywirusa dla workDir ' +
      `i wznów: ${RESUME(ctx.step ?? 'gradle')}.`,
  },
  {
    id: 'mxbuild-model',
    title: 'błędy w modelu Mendix',
    steps: ['mxbuild'],
    patterns: [
      /Błędy w modelu \(\d+\)/,
      /\bCE\d{4}\b/,
      /The (app|project) contains (\d+ )?errors?/i,
    ],
    hint: () =>
      'Projekt Mendix ma błędy spójności. Otwórz go w Studio Pro, w oknie Errors (menu View → Errors) popraw ' +
      'wszystkie błędy, zapisz projekt i wznów: mxnb run --from mxbuild.',
  },
  {
    id: 'mxbuild-dotnet',
    title: 'brak .NET dla MxBuild',
    steps: ['mxbuild'],
    patterns: [
      /You must install or update \.NET to run this application/i,
      /install (the )?\.NET (Desktop )?Runtime/i,
      /hostfxr\.dll/i,
    ],
    hint: () =>
      'MxBuild wymaga .NET Desktop Runtime (x64) w wersji z wymagań Studio Pro – zainstaluj go (instalator Studio Pro ' +
      'robi to automatycznie) albo z https://dotnet.microsoft.com/download, potem wznów: mxnb run --from mxbuild.',
  },
  {
    id: 'metro-sha1',
    title: 'Metro: „Failed to get the SHA-1”',
    steps: ['mxbuild'],
    patterns: [/Failed to get the SHA-1 for/i],
    hint: () =>
      'Pakowanie natywne (Metro) nie widzi pliku pod podaną ścieżką. Sprawdź, czy mendix.projectFile ma dokładnie taką ' +
      'wielkość liter jak na dysku (np. C:\\DEV\\…, nie C:\\dev\\…), zamknij Studio Pro z tym projektem i wznów: ' +
      'mxnb run --from mxbuild.',
  },
];

/**
 * Szuka znanych błędów w liniach wyjścia. Zwraca pozycje w kolejności katalogu (najważniejsze pierwsze),
 * każdą raz, maksymalnie `max`.
 * @param {string[]} lines
 * @param {{ step?: string, androidHome?: string, max?: number }} [ctx]
 * @returns {{ id: string, title: string, hint: string, line: string }[]}
 */
export function findKnownErrors(lines, ctx = {}) {
  const { max = 3 } = ctx;
  const found = [];
  for (const entry of KNOWN_ERRORS) {
    if (found.length >= max) break;
    if (ctx.step && entry.steps && !entry.steps.includes(ctx.step)) continue;
    let hit = null;
    for (const line of lines) {
      for (const re of entry.patterns) {
        const m = re.exec(line);
        if (m) {
          hit = { m, line };
          break;
        }
      }
      if (hit) break;
    }
    if (hit) {
      found.push({
        id: entry.id,
        title: entry.title,
        hint: entry.hint(hit.m, ctx),
        line: hit.line.trim(),
      });
    }
  }
  return found;
}

/** Tekst podpowiedzi do dołączenia do komunikatu błędu (pusty, gdy nic nie rozpoznano). */
export function formatKnownErrors(found) {
  return found.map((f) => `Podpowiedź (${f.title}): ${f.hint}`).join('\n');
}

/** Wygodny skrót: linie → tekst podpowiedzi albo null. */
export function knownErrorHint(lines, ctx = {}) {
  const text = formatKnownErrors(findKnownErrors(lines, ctx));
  return text || null;
}
