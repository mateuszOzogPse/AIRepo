import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runPreflight,
  formatPreflightTable,
  createPreflightStep,
  PreflightError,
  REQUIREMENTS,
} from '../../src/core/preflight.js';
import { compareVersions, parseJavaVersion, parseVersion } from '../../src/core/versions.js';
import { readMendixVersion } from '../../src/core/mendix-project.js';

const W = path.win32;
const GB = 1024 ** 3;
const SDK = 'C:\\Users\\jan\\AppData\\Local\\Android\\Sdk';
const JDK25 = 'C:\\Program Files\\Eclipse Adoptium\\jdk-25';
const JDK17 = 'C:\\Program Files\\Eclipse Adoptium\\jdk-17';
const MX = 'C:\\Program Files\\Mendix\\11.17.0.12345\\modeler\\mxbuild.exe';

/** Kompletne, poprawne środowisko Windows; `over` nadpisuje fragmenty. */
function env(over = {}) {
  const files = new Set([
    MX,
    W.join(JDK25, 'bin', 'java.exe'),
    W.join(JDK17, 'bin', 'java.exe'),
    W.join(SDK, 'licenses', 'android-sdk-license'),
    ...(over.addFiles ?? []),
  ]);
  for (const f of over.removeFiles ?? []) files.delete(f);
  const dirs = new Set([
    'C:\\',
    SDK,
    JDK25,
    JDK17,
    ...REQUIREMENTS.android.sdkPackages.map((p) => W.join(SDK, ...p.split(';'))),
  ]);
  for (const d of over.removeDirs ?? []) dirs.delete(d);
  const javaOut = { [JDK25]: '25.0.1', [JDK17]: '17.0.13', ...(over.javaVersions ?? {}) };
  return {
    platform: 'win32',
    nodeVersion: over.nodeVersion ?? '24.11.0',
    env: {
      JAVA_HOME: JDK17,
      LOCALAPPDATA: 'C:\\Users\\jan\\AppData\\Local',
      ProgramFiles: 'C:\\Program Files',
      ...(over.env ?? {}),
    },
    isFile: (p) => files.has(p),
    isDir: (p) => dirs.has(p),
    readdir: (p) =>
      p === 'C:\\Program Files\\Mendix' ? (over.mendixDirs ?? ['10.24.0', '11.17.0.12345']) : [],
    exec: async (cmd, args) => {
      if (cmd.endsWith('java.exe')) {
        const home = W.dirname(W.dirname(cmd));
        return {
          code: 0,
          stdout: '',
          stderr: `openjdk version "${javaOut[home]}" 2025-10-21\nOpenJDK Runtime`,
        };
      }
      if (cmd === 'reg') {
        return over.longPaths === false
          ? { code: 0, stdout: '    LongPathsEnabled    REG_DWORD    0x0\n', stderr: '' }
          : { code: 0, stdout: '    LongPathsEnabled    REG_DWORD    0x1\n', stderr: '' };
      }
      throw new Error(`nieoczekiwane polecenie ${cmd} ${args}`);
    },
    statfs: async () => ({ bsize: 4096, bavail: ((over.freeGb ?? 100) * GB) / 4096 }),
    readMendixVersion: over.readMendixVersion ?? (async () => '11.17.0'),
  };
}

function config(over = {}) {
  return {
    mendix: { projectFile: 'C:\\proj\\App.mpr', skipMxBuild: false, ...(over.mendix ?? {}) },
    javaHome: { mxbuild: JDK25, ...(over.javaHome ?? {}) },
    workDir: over.workDir ?? 'C:\\mxnb\\App',
    ...(over.androidHome && { androidHome: over.androidHome }),
  };
}

const byId = (res, id) => res.results.find((r) => r.id === id);

test('kompletne środowisko → wszystko OK, tabela podsumowania', async () => {
  const res = await runPreflight(config(), env());
  assert.equal(res.ok, true, formatPreflightTable(res.results));
  assert.equal(res.info.mxbuild, MX);
  assert.equal(res.info.mendixVersion, '11.17.0');
  assert.equal(res.info.androidHome, SDK);
  assert.equal(res.info.javaHomeGradle, JDK17);
  const table = formatPreflightTable(res.results);
  assert.match(table, /✓ Node\.js +24\.11\.0/);
  assert.match(table, /✓ MxBuild +C:\\Program Files\\Mendix\\11\.17\.0\.12345/);
  assert.equal(table.includes('Naprawa'), false);
});

test('Node 22.13+ i 24 akceptowane bez ostrzeżenia (D4)', async () => {
  for (const v of ['22.13.0', '22.23.5', '24.11.0']) {
    const res = await runPreflight(config(), env({ nodeVersion: v }));
    assert.equal(byId(res, 'node').status, 'ok', v);
  }
});

test('platforma API 37 w katalogu android-37.0 (nowsze SDK) = zainstalowana', async () => {
  const e = env({ removeDirs: [W.join(SDK, 'platforms', 'android-37')] });
  const isDir = e.isDir;
  e.isDir = (p) => p === W.join(SDK, 'platforms', 'android-37.0') || isDir(p);
  const res = await runPreflight(config(), e);
  assert.equal(byId(res, 'sdk:platforms;android-37').status, 'ok');
});

const failures = [
  ['node', { nodeVersion: '22.11.0' }, {}, /≥ 22\.13\.0/, /nodejs\.org/],
  [
    'mendix',
    {
      readMendixVersion: async () => {
        throw new Error('zablokowany');
      },
    },
    {},
    /zablokowany/,
    /mendix\.projectFile/,
  ],
  [
    'mxbuild',
    { mendixDirs: ['10.24.0'] },
    {},
    /nie znaleziono MxBuild 11\.17\.0/,
    /Studio Pro 11\.17\.0/,
  ],
  [
    'mxbuild',
    {},
    { mendix: { mxbuild: 'D:\\brak\\mxbuild.exe' } },
    /nie znaleziono D:\\brak/,
    /mendix\.mxbuild/,
  ],
  [
    'jdkMxbuild',
    {},
    { javaHome: { mxbuild: undefined }, envJava: true },
    /wymagany JDK 25, znaleziono 17/,
    /javaHome\.mxbuild/,
  ],
  [
    'jdkMxbuild',
    { removeFiles: [W.join(JDK25, 'bin', 'java.exe')] },
    {},
    /brak .*java\.exe/,
    /JAVA_HOME/,
  ],
  ['jdkGradle', { env: { JAVA_HOME: undefined } }, {}, /nie ustawiono JDK/, /javaHome\.gradle/],
  [
    'jdkGradle',
    { javaVersions: { [JDK17]: '11.0.2' } },
    {},
    /wymagany JDK ≥ 17, znaleziono 11/,
    /JDK 17/,
  ],
  [
    'androidSdk',
    { env: { LOCALAPPDATA: undefined } },
    {},
    /nie ustawiono ANDROID_HOME/,
    /ANDROID_HOME/,
  ],
  [
    'sdk:ndk;27.3.13750724',
    { removeDirs: [W.join(SDK, 'ndk', '27.3.13750724')] },
    {},
    /brak komponentu/,
    /sdkmanager\.bat" "ndk;27\.3\.13750724"/,
  ],
  [
    'sdk:build-tools;37.0.0',
    { removeDirs: [W.join(SDK, 'build-tools', '37.0.0')] },
    {},
    /brak komponentu/,
    /build-tools;37\.0\.0/,
  ],
  [
    'sdk:platforms;android-37',
    { removeDirs: [W.join(SDK, 'platforms', 'android-37')] },
    {},
    /brak komponentu/,
    /platforms;android-37/,
  ],
  [
    'sdk:platform-tools',
    { removeDirs: [W.join(SDK, 'platform-tools')] },
    {},
    /brak komponentu/,
    /platform-tools/,
  ],
  [
    'sdkLicenses',
    { removeFiles: [W.join(SDK, 'licenses', 'android-sdk-license')] },
    {},
    /licencje/,
    /--licenses/,
  ],
  ['disk', { freeGb: 3 }, {}, /za mało miejsca/, /zwolnij miejsce/],
];

for (const [id, envOver, cfgOver, msgRe, fixRe] of failures) {
  test(`brak/zła wartość: ${id} → osobny komunikat z instrukcją naprawy (${msgRe.source.slice(0, 30)})`, async () => {
    const cfg = config(cfgOver);
    if (cfgOver.envJava) delete cfg.javaHome.mxbuild;
    const res = await runPreflight(cfg, env(envOver));
    assert.equal(res.ok, false);
    const errs = res.results.filter((r) => r.status === 'error');
    assert.equal(errs.length, 1, formatPreflightTable(res.results));
    assert.equal(errs[0].id, id);
    assert.match(errs[0].message, msgRe);
    assert.match(errs[0].fix, fixRe);
  });
}

test('ostrzeżenia: JDK Gradle spoza 17/21, mało miejsca, długi workDir ze spacją, LongPaths wyłączone', async () => {
  const res = await runPreflight(
    config({ workDir: 'C:\\Users\\Jan Kowalski\\Documents\\projekty\\mobilne\\AIAppMobile' }),
    env({ javaVersions: { [JDK17]: '25.0.1' }, freeGb: 10, longPaths: false }),
  );
  assert.equal(res.ok, true);
  const warns = res.results.filter((r) => r.status === 'warn').map((r) => r.id);
  assert.deepEqual(warns.sort(), ['disk', 'jdkGradle', 'longPaths', 'workDir']);
  assert.match(byId(res, 'workDir').message, /znaków.*spacje/);
  assert.match(byId(res, 'longPaths').fix, /LongPathsEnabled -Value 1/);
  assert.match(byId(res, 'jdkGradle').message, /zweryfikowane JDK: 17, 21; build na JDK 25/);
});

test('JDK 21 dla Gradle akceptowany bez ostrzeżenia (D18)', async () => {
  const res = await runPreflight(config(), env({ javaVersions: { [JDK17]: '21.0.2' } }));
  assert.equal(byId(res, 'jdkGradle').status, 'ok');
});

test('skipMxBuild → MxBuild i JDK MxBuild pominięte', async () => {
  const res = await runPreflight(
    config({ mendix: { skipMxBuild: true } }),
    env({ mendixDirs: [] }),
  );
  assert.equal(res.ok, true);
  assert.equal(byId(res, 'mxbuild').status, 'skip');
  assert.equal(byId(res, 'jdkMxbuild'), undefined);
});

test('androidHome z konfiguracji ma pierwszeństwo, ANDROID_HOME nieistniejący → komunikat ze ścieżką', async () => {
  const res = await runPreflight(
    config({ androidHome: 'D:\\sdk' }),
    env({ env: { LOCALAPPDATA: undefined, ANDROID_HOME: 'E:\\sdk' } }),
  );
  assert.match(byId(res, 'androidSdk').message, /D:\\sdk; E:\\sdk/);
});

test('autodetekcja MxBuild wybiera najnowszy build danej wersji', async () => {
  const MX2 = 'C:\\Program Files\\Mendix\\11.17.0.20000\\modeler\\mxbuild.exe';
  const res = await runPreflight(
    config(),
    env({ mendixDirs: ['11.17.0.12345', '11.17.0.20000', '11.17.1.1'], addFiles: [MX2] }),
  );
  assert.equal(res.info.mxbuild, MX2);
});

test('krok pipeline: błąd → PreflightError z listą wszystkich problemów', async () => {
  const step = createPreflightStep(config(), env({ nodeVersion: '20.0.0', freeGb: 1 }));
  const logs = [];
  await assert.rejects(step.run({ log: (m) => logs.push(m) }), (err) => {
    assert.ok(err instanceof PreflightError);
    assert.match(err.message, /\(2\)/);
    assert.match(err.message, /Naprawa: zainstaluj Node\.js/);
    return true;
  });
  assert.ok(logs.some((l) => l.includes('Sprawdzenie środowiska')));
  const okStep = createPreflightStep(config(), env());
  const info = await okStep.run({ log: () => {} });
  assert.equal(info.mxbuild, MX);
});

test('porównywanie wersji', () => {
  assert.ok(compareVersions('24.0.0', '24') === 0);
  assert.ok(compareVersions('22.11.0', '24') < 0);
  assert.ok(compareVersions('v21.0.1', '21.0.0') > 0);
  assert.ok(compareVersions('11.17.0.20000', '11.17.0.12345') > 0);
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.deepEqual(parseVersion('21.0.1-beta.1'), [21, 0, 1]);
  assert.throws(() => parseVersion('abc'), /Niepoprawna wersja/);
});

test('parsowanie java -version', () => {
  assert.deepEqual(parseJavaVersion('openjdk version "17.0.13" 2024-10-15'), {
    major: 17,
    full: '17.0.13',
  });
  assert.deepEqual(parseJavaVersion('java version "1.8.0_392"'), { major: 8, full: '1.8.0_392' });
  assert.equal(parseJavaVersion('openjdk version "25" 2025-09-16').major, 25);
  assert.equal(parseJavaVersion('brak'), null);
});

test('wersja Mendix z AIAppMobile.mpr', async () => {
  const mpr = fileURLToPath(new URL('../../../../MendixProject/AIAppMobile.mpr', import.meta.url));
  assert.equal(await readMendixVersion(mpr), '11.17.0');
  await assert.rejects(readMendixVersion('/nie/ma.mpr'), /Nie można odczytać wersji Mendix/);
});
