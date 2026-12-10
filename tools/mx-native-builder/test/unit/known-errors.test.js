import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KNOWN_ERRORS,
  findKnownErrors,
  formatKnownErrors,
  knownErrorHint,
} from '../../src/core/known-errors.js';

/**
 * Przykładowe fragmenty logów dla każdej pozycji katalogu (T3.1): [id, krok, linie, oczekiwany fragment podpowiedzi].
 * Linie pochodzą z prawdziwych komunikatów Gradle / AGP / npm / MxBuild (część z buildów u użytkownika – S6, S11).
 */
const SAMPLES = [
  [
    'disk-space',
    'gradle',
    [
      '> Task :react-native-reanimated:buildCMakeDebug[x86] FAILED',
      'C/C++: ninja: error: mkdir(CMakeFiles/reanimated.dir): No space left on device',
    ],
    /Brak miejsca na dysku[\s\S]*mxnb run --from gradle/,
  ],
  [
    'disk-space',
    'configure',
    ['npm error code ENOSPC', 'npm error syscall write'],
    /mxnb run --from configure/,
  ],
  [
    'sdk-licenses',
    'gradle',
    [
      '* What went wrong:',
      "Could not determine the dependencies of task ':app:compileAppstoreReleaseJavaWithJavac'.",
      '> Failed to install the following Android SDK packages as some licences have not been accepted.',
      '     build-tools;37.0.0 Android SDK Build-Tools 37',
    ],
    /sdkmanager\.bat" --licenses/,
  ],
  [
    'ndk-missing',
    'gradle',
    ['[CXX1101] NDK at C:\\Android\\Sdk\\ndk\\27.3.13750724 did not have a source.properties file'],
    /"ndk;27\.3\.13750724"/,
  ],
  [
    'ndk-missing',
    'gradle',
    [
      '> No version of NDK matched the requested version 26.1.10909125. Versions available locally: 27.3.13750724',
    ],
    /"ndk;26\.1\.10909125"/,
  ],
  [
    'cmake-missing',
    'gradle',
    ["[CXX1300] CMake '3.22.1' was not found in SDK, PATH, or by cmake.dir property."],
    /"cmake;3\.22\.1"/,
  ],
  [
    'long-paths',
    'gradle',
    [
      'C/C++: ninja: error: Stat(C:/Users/jan.kowalski/AppData/Local/Temp/mxnb/…/RNCSafeAreaViewShadowNode.cpp.o): Filename longer than 260 characters',
    ],
    /LongPathsEnabled[\s\S]*C:\\mx\\<aplikacja>/,
  ],
  [
    'long-paths',
    'configure',
    ["npm error ENAMETOOLONG: name too long, open 'C:\\…'"],
    /LongPathsEnabled/,
  ],
  [
    'cmake-dirty-loop',
    'gradle',
    [
      'C/C++: -- Re-running CMake...',
      "C/C++: ninja: error: manifest 'build.ninja' still dirty after 100 tries",
    ],
    /bez kropek i spacji[\s\S]*mxnb run --clean/,
  ],
  [
    'codegen-headers',
    'gradle',
    [
      "C/C++: fatal error: 'react/renderer/components/rnpicker/Props.h' file not found",
      "C/C++: fatal error: 'RNFastImageSpec.h' file not found",
    ],
    /--no-configure-on-demand[\s\S]*\.cxx/,
  ],
  [
    'jdk-version',
    'gradle',
    [
      '* What went wrong:',
      "BUG! exception in phase 'semantic analysis' in source unit '_BuildScript_' Unsupported class file major version 69",
    ],
    /Gradle wymaga JDK 17 lub 21[\s\S]*\(użyto JDK 25\)/,
  ],
  [
    'jdk-version',
    'gradle',
    ['> Android Gradle plugin requires Java 17 to run. You are currently using Java 11.'],
    /javaHome\.gradle/,
  ],
  [
    'jdk-version',
    'mxbuild',
    [
      'Exception in thread "main" java.lang.UnsupportedClassVersionError: com/mendix/m2ee/server/Main has been compiled by a more recent version of the Java Runtime (class file version 69.0), this version of the Java Runtime only recognizes class file versions up to 65.0',
    ],
    /MxBuild wymaga JDK 25[\s\S]*\(użyto JDK 25\)[\s\S]*--from mxbuild/,
  ],
  [
    'jvm-memory',
    'gradle',
    ['> Java heap space', 'Expiring Daemon because JVM heap space is exhausted'],
    /org\.gradle\.jvmargs=-Xmx6g/,
  ],
  [
    'npm-eresolve',
    'configure',
    [
      'npm error code ERESOLVE',
      'npm error ERESOLVE unable to resolve dependency tree',
      'npm error Found: react-native-blob-util@0.21.2',
      'npm error Could not resolve dependency:',
    ],
    /strict-peer-deps[\s\S]*--from native-deps/,
  ],
  [
    'npm-tls',
    'configure',
    [
      'npm error code SELF_SIGNED_CERT_IN_CHAIN',
      'npm error errno SELF_SIGNED_CERT_IN_CHAIN',
      'npm error request to https://registry.npmjs.org/react-native failed, reason: self-signed certificate in certificate chain',
    ],
    /npm config set cafile[\s\S]*nie wyłączaj/,
  ],
  [
    'npm-network',
    'configure',
    [
      'npm error code ETIMEDOUT',
      'npm error network request to https://registry.npmjs.org/semver failed, reason: connect ETIMEDOUT 104.16.1.35:443',
    ],
    /registry\.npmjs\.org[\s\S]*https-proxy/,
  ],
  [
    'gradle-tls',
    'gradle',
    [
      '> Could not resolve com.android.tools.build:gradle:8.12.0.',
      '   > sun.security.validator.ValidatorException: PKIX path building failed: sun.security.provider.certpath.SunCertPathBuilderException: unable to find valid certification path to requested target',
    ],
    /keytool\.exe" -importcert -cacerts/,
  ],
  [
    'gradle-network',
    'gradle',
    [
      '* What went wrong:',
      "Could not resolve all files for configuration ':app:appstoreReleaseRuntimeClasspath'.",
      "   > Could not GET 'https://dl.google.com/dl/android/maven2/androidx/core/core/1.16.0/core-1.16.0.pom'.",
    ],
    /systemProp\.https\.proxyHost/,
  ],
  [
    'file-locked',
    'gradle',
    [
      "> java.io.IOException: Unable to delete directory 'C:\\mx\\AIAppMobile\\android\\app\\build\\intermediates'",
    ],
    /zablokowany[\s\S]*--from gradle/,
  ],
  [
    'file-locked',
    'configure',
    [
      "npm error EBUSY: resource busy or locked, rename 'C:\\mx\\AIAppMobile\\node_modules\\.staging'",
    ],
    /--from configure/,
  ],
  [
    'mxbuild-model',
    'mxbuild',
    ['Błędy w modelu (2) – popraw je w Studio Pro:', '  [CE1613] Brak encji'],
    /View → Errors[\s\S]*--from mxbuild/,
  ],
  [
    'mxbuild-dotnet',
    'mxbuild',
    [
      'You must install or update .NET to run this application.',
      "Framework: 'Microsoft.WindowsDesktop.App', version '10.0.0' (x64)",
    ],
    /\.NET Desktop Runtime/,
  ],
  [
    'metro-sha1',
    'mxbuild',
    [
      'Error: Failed to get the SHA-1 for: C:\\dev\\mxnbtest\\AIAppMobile\\deployment\\native\\index.js.',
    ],
    /wielkość liter/,
  ],
];

for (const [id, step, lines, expected] of SAMPLES) {
  test(`znany błąd ${id} (krok ${step}) → podpowiedź`, () => {
    const found = findKnownErrors(lines, { step });
    assert.equal(found[0]?.id, id, `rozpoznano: ${found.map((f) => f.id).join(', ') || '(nic)'}`);
    assert.match(found[0].hint, expected);
    assert.ok(lines.some((l) => l.trim() === found[0].line));
  });
}

test('każda pozycja katalogu ma przykładowy log w testach', () => {
  const covered = new Set(SAMPLES.map(([id]) => id));
  const missing = KNOWN_ERRORS.map((e) => e.id).filter((id) => !covered.has(id));
  assert.deepEqual(missing, []);
  assert.equal(new Set(KNOWN_ERRORS.map((e) => e.id)).size, KNOWN_ERRORS.length, 'unikalne id');
});

test('zwykłe wyjście bez znanych błędów → brak podpowiedzi', () => {
  const lines = [
    '> Task :app:mergeAppstoreReleaseResources',
    'BUILD FAILED in 3m 12s',
    'npm warn deprecated x',
  ];
  assert.deepEqual(findKnownErrors(lines, { step: 'gradle' }), []);
  assert.equal(knownErrorHint(lines), null);
});

test('wzorce kroku: ERESOLVE nie podpowiada w Gradle, NDK nie podpowiada w npm', () => {
  assert.deepEqual(findKnownErrors(['npm error code ERESOLVE'], { step: 'gradle' }), []);
  assert.deepEqual(
    findKnownErrors(['[CXX1101] NDK at x did not have a source.properties file'], {
      step: 'configure',
    }),
    [],
  );
  // bez kroku – wszystkie pozycje
  assert.equal(findKnownErrors(['npm error code ERESOLVE'])[0].id, 'npm-eresolve');
});

test('kilka przyczyn → kolejność katalogu, każda raz, maks. 3', () => {
  const lines = [
    'Unsupported class file major version 69',
    'No space left on device',
    'No space left on device',
    'Filename longer than 260 characters',
    'Java heap space',
  ];
  const found = findKnownErrors(lines, { step: 'gradle' });
  assert.deepEqual(
    found.map((f) => f.id),
    ['disk-space', 'long-paths', 'jdk-version'],
  );
  const text = formatKnownErrors(found);
  assert.equal(text.split('\n').length, 3);
  assert.match(text, /^Podpowiedź \(brak miejsca na dysku\): /);
});

test('ścieżka Android SDK z konfiguracji w poleceniu sdkmanager', () => {
  const [f] = findKnownErrors(['some licences have not been accepted'], {
    step: 'gradle',
    androidHome: 'C:\\Android\\Sdk',
  });
  assert.match(
    f.hint,
    /"C:\\Android\\Sdk\\cmdline-tools\\latest\\bin\\sdkmanager\.bat" --licenses/,
  );
});
