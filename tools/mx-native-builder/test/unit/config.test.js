import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  validateConfig,
  loadConfig,
  ConfigError,
  toFieldPath,
  DEFAULT_PERMISSIONS,
  DEFAULT_CAPABILITIES,
} from '../../src/config/config.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const FIXTURE = here('../fixtures/aiappmobile.build-config.json');
const EXAMPLE = here('../../examples/build-config.example.json');
const GOLDEN_CONFIG = JSON.parse(readFileSync(here('../golden/AIAppMobile/config.json'), 'utf8'));

const allExist = { isFile: () => true, isDir: () => true };
const noneExist = { isFile: () => false, isDir: () => false };

function base(overrides = {}) {
  return {
    mendix: { projectFile: 'App.mpr' },
    app: {
      appName: 'Moja Apka',
      appIdentifier: 'com.firma.apka',
      appVersion: '1.0.0',
      buildNumber: 1,
      runtimeUrl: 'https://apka.firma.pl/',
    },
    ...overrides,
  };
}

function check(raw, opts = {}) {
  return validateConfig(raw, { configDir: '/cfg', platform: 'linux', fs: allExist, ...opts });
}

function errorFor(raw, field, opts) {
  const { errors } = check(raw, opts);
  const e = errors.find((x) => x.path === field);
  assert.ok(e, `brak błędu dla ${field}; błędy: ${JSON.stringify(errors)}`);
  return e.message;
}

test('konfiguracja AIAppMobile (fixture) przechodzi na prawdziwym systemie plików', async () => {
  const { config, warnings } = await loadConfig(FIXTURE);
  assert.equal(config.app.bundleName.main, 'AIAppMobile');
  assert.equal(config.app.bundleName.dev, 'AIAppMobileDev');
  assert.deepEqual(config.app.permissions, GOLDEN_CONFIG.permissions);
  assert.deepEqual(config.app.capabilities, GOLDEN_CONFIG.capabilities);
  assert.equal(config.app.hermesEnabled, true);
  assert.equal(config.app.cookieEncryptionEnabled, false);
  assert.deepEqual(config.app.deviceTarget, { phone: true, tablet: false });
  assert.ok(path.isAbsolute(config.mendix.projectFile));
  assert.deepEqual(
    warnings.map((w) => w.path),
    ['app.runtimeUrl'],
  );
});

test('przykład examples/build-config.example.json jest poprawny (Windows, pliki istnieją)', () => {
  const raw = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const { errors, config } = validateConfig(raw, {
    configDir: 'C:\\repo\\tools\\mx-native-builder\\examples',
    platform: 'win32',
    fs: allExist,
  });
  assert.deepEqual(errors, []);
  assert.equal(config.workDir, 'C:\\mxnb\\AIAppMobile');
  assert.equal(config.mendix.projectFile, 'C:\\repo\\MendixProject\\AIAppMobile.mpr');
});

test('domyślne wartości', () => {
  const { config, errors } = check(base());
  assert.deepEqual(errors, []);
  assert.equal(config.configVersion, 1);
  assert.equal(config.mendix.skipMxBuild, false);
  assert.equal(config.signing.mode, 'ask');
  assert.equal(config.aab, false);
  assert.equal(config.outputDir, '/cfg/dist');
  assert.equal(config.workDir, '/cfg/work/MojaApka');
  assert.deepEqual(config.app.bundleName, { main: 'Moja Apka', dev: 'Moja ApkaDev' });
  assert.deepEqual(config.app.orientation, { portrait: true, landscape: false });
  assert.deepEqual(config.app.permissions, DEFAULT_PERMISSIONS);
  assert.deepEqual(config.app.capabilities, DEFAULT_CAPABILITIES);
  assert.deepEqual(config.assets.fonts, []);
});

test('workDir domyślnie %USERPROFILE%\\mxnb\\<appName> na Windows', () => {
  const { config } = check(base(), {
    platform: 'win32',
    configDir: 'D:\\cfg',
    homeDir: 'C:\\Users\\jan',
  });
  assert.equal(config.workDir, 'C:\\Users\\jan\\mxnb\\MojaApka');
});

test('capabilities użytkownika scalane z domyślnymi', () => {
  const raw = base();
  raw.app.capabilities = { maps: { enabled: true, value: 'KLUCZ' } };
  const { config } = check(raw);
  assert.equal(config.app.capabilities.maps.enabled, true);
  assert.equal(config.app.capabilities.maps.value, 'KLUCZ');
  assert.equal(config.app.capabilities.pushNotifications.enabled, false);
  assert.equal(config.app.capabilities.deepLink.android.webLinks.length, 1);
});

test('reguła: identyfikator a.b.c', () => {
  for (const bad of ['apka', 'com..apka', '1com.apka', 'com.firma-x.apka', 'com.apka.']) {
    const raw = base();
    raw.app.appIdentifier = bad;
    assert.match(errorFor(raw, 'app.appIdentifier'), /oczekiwany format a\.b/);
  }
  for (const ok of ['myapp.aiappmobile', 'com.firma.apka_2']) {
    const raw = base();
    raw.app.appIdentifier = ok;
    assert.deepEqual(check(raw).errors, []);
  }
});

test('reguła: wersja semver X.Y.Z', () => {
  for (const bad of ['1.0', '1.0.0-beta', 'v1.0.0', '01.0.0']) {
    const raw = base();
    raw.app.appVersion = bad;
    assert.match(errorFor(raw, 'app.appVersion'), /format X\.Y\.Z/);
  }
});

test('reguła: buildNumber całkowity ≥ 1', () => {
  const cases = [
    [0, /≥ 1/],
    [1.5, /liczba całkowita/],
    ['2', /liczba całkowita/],
    [2100000001, /≤ 2100000000/],
  ];
  for (const [v, re] of cases) {
    const raw = base();
    raw.app.buildNumber = v;
    assert.match(errorFor(raw, 'app.buildNumber'), re);
  }
});

test('reguła: runtimeUrl – URL, ostrzeżenie bez https', () => {
  let raw = base();
  raw.app.runtimeUrl = 'nie url';
  assert.match(errorFor(raw, 'app.runtimeUrl'), /niepoprawny adres URL/);
  raw = base();
  raw.app.runtimeUrl = 'ftp://x/';
  assert.match(errorFor(raw, 'app.runtimeUrl'), /http:\/\/ lub https:\/\//);
  raw = base();
  raw.app.runtimeUrl = 'http://10.0.0.1:8080/';
  const { errors, warnings } = check(raw);
  assert.deepEqual(errors, []);
  assert.match(warnings[0].message, /bez https/);
});

test('reguła: istnienie plików i katalogów', () => {
  const raw = base({
    mendix: { projectFile: 'App.mpr', mxbuild: 'mx/mxbuild.exe' },
    javaHome: { mxbuild: 'jdk25', gradle: 'jdk17' },
    androidHome: 'sdk',
    assets: { icon: 'i.png', splash: 's.png', fonts: ['f.ttf'] },
    signing: { mode: 'sign', keystore: 'k.jks', alias: 'a' },
  });
  const { errors } = check(raw, { fs: noneExist });
  assert.deepEqual(errors.map((e) => e.path).sort(), [
    'androidHome',
    'assets.fonts[0]',
    'assets.icon',
    'assets.splash',
    'javaHome.gradle',
    'javaHome.mxbuild',
    'mendix.mxbuild',
    'mendix.projectFile',
    'signing.keystore',
  ]);
  assert.match(
    errors.find((e) => e.path === 'javaHome.gradle').message,
    /katalog nie istnieje: \/cfg\/jdk17/,
  );
  assert.match(
    errors.find((e) => e.path === 'mendix.projectFile').message,
    /plik nie istnieje: \/cfg\/App\.mpr/,
  );
});

test('reguła: signing.mode ∈ sign|unsigned|ask', () => {
  const raw = base({ signing: { mode: 'tak' } });
  assert.match(errorFor(raw, 'signing.mode'), /dozwolone wartości: sign, unsigned, ask/);
});

test('reguła: sign wymaga keystore i alias', () => {
  const { errors } = check(base({ signing: { mode: 'sign' } }));
  assert.deepEqual(errors.map((e) => e.path).sort(), ['signing.alias', 'signing.keystore']);
});

test('reguła: unsigned nie sprawdza istnienia keystore', () => {
  const raw = base({ signing: { mode: 'unsigned', keystore: 'brak.jks' } });
  assert.deepEqual(
    check(raw, { fs: { isFile: (p) => p.endsWith('.mpr'), isDir: () => true } }).errors,
    [],
  );
});

test('reguła: javaHome.mxbuild / javaHome.gradle – tylko te klucze, typ tekst', () => {
  assert.match(errorFor(base({ javaHome: { ant: 'x' } }), 'javaHome.ant'), /nieznane pole/);
  assert.match(
    errorFor(base({ javaHome: { gradle: 17 } }), 'javaHome.gradle'),
    /oczekiwano: tekst/,
  );
});

test('reguła: pola wymagane i nieznane pola ze ścieżką', () => {
  const raw = base();
  delete raw.app.appVersion;
  raw.app.appVerison = '1.0.0';
  delete raw.mendix;
  const { errors } = check(raw);
  assert.deepEqual(errors.map((e) => `${e.path}: ${e.message}`).sort(), [
    'app.appVerison: nieznane pole (literówka?)',
    'app.appVersion: pole wymagane',
    'mendix: pole wymagane',
  ]);
});

test('reguła: projekt .mpr, czcionki .ttf/.otf, wersja szablonu', () => {
  assert.match(
    errorFor(base({ mendix: { projectFile: 'App.zip' } }), 'mendix.projectFile'),
    /\.mpr/,
  );
  assert.match(
    errorFor(base({ assets: { fonts: ['a.woff'] } }), 'assets.fonts[0]'),
    /\.ttf lub \.otf/,
  );
  assert.match(errorFor(base({ templateVersion: '21' }), 'templateVersion'), /vX\.Y\.Z/);
});

test('reguła: co najmniej jedno urządzenie i jedna orientacja', () => {
  const raw = base();
  raw.app.deviceTarget = { phone: false, tablet: false };
  raw.app.orientation = { portrait: false };
  const { errors } = check(raw);
  assert.deepEqual(errors.map((e) => e.path).sort(), ['app.deviceTarget', 'app.orientation']);
});

test('reguła: icon/iconsDir i splash/splashDir wykluczają się', () => {
  const { errors } = check(
    base({ assets: { icon: 'a.png', iconsDir: 'i', splash: 's.png', splashDir: 's' } }),
  );
  assert.equal(errors.filter((e) => e.path === 'assets').length, 2);
});

test('permissions: platform android|ios', () => {
  const raw = base();
  raw.app.permissions = [{ name: 'X', platform: 'windows' }];
  assert.match(errorFor(raw, 'app.permissions[0].platform'), /android, ios/);
});

test('loadConfig: brak pliku i niepoprawny JSON → ConfigError po polsku', async () => {
  await assert.rejects(loadConfig('/nie/ma/build-config.json'), (err) => {
    assert.ok(err instanceof ConfigError);
    assert.match(err.message, /mxnb init/);
    return true;
  });
  await assert.rejects(loadConfig(here('../unit/cli.test.js')), /niepoprawny JSON/);
});

test('toFieldPath', () => {
  assert.equal(toFieldPath('/app/permissions/0/name'), 'app.permissions[0].name');
  assert.equal(toFieldPath('', 'mendix'), 'mendix');
});

const gsJson = (...names) =>
  JSON.stringify({
    client: names.map((n) => ({ client_info: { android_client_info: { package_name: n } } })),
  });
const withFile = (text) => ({ ...allExist, readText: () => text });

test('Firebase: push bez google-services.json → błąd; z plikiem → firebaseAndroid i localNotifications włączone', () => {
  const raw = base();
  raw.app.capabilities = { pushNotifications: { enabled: true } };
  assert.match(errorFor(raw, 'assets.firebaseAndroid'), /google-services\.json.*pushNotifications/);

  raw.assets = { firebaseAndroid: 'firebase/google-services.json' };
  const { config, errors, warnings } = check(raw, {
    fs: withFile('\uFEFF' + gsJson('com.firma.apka')),
  });
  assert.deepEqual(errors, []);
  assert.equal(config.assets.firebaseAndroid, '/cfg/firebase/google-services.json');
  assert.equal(config.app.capabilities.firebaseAndroid.enabled, true);
  assert.equal(config.app.capabilities.localNotifications.enabled, true);
  assert.ok(warnings.some((w) => w.path === 'app.capabilities.localNotifications'));
});

test('Firebase: crashlytics bez pliku → błąd; plik bez appIdentifier / zły JSON → błąd; brak capabilities → OK', () => {
  const raw = base();
  raw.app.capabilities = { crashlytics: { enabled: true } };
  assert.match(errorFor(raw, 'assets.firebaseAndroid'), /crashlytics/);

  raw.assets = { firebaseAndroid: 'gs.json' };
  assert.match(
    errorFor(raw, 'assets.firebaseAndroid', { fs: withFile(gsJson('com.inna.apka')) }),
    /brak aplikacji „com\.firma\.apka”.*com\.inna\.apka/,
  );
  assert.match(
    errorFor(raw, 'assets.firebaseAndroid', { fs: withFile('{ zły') }),
    /niepoprawny JSON/,
  );
  assert.match(errorFor(raw, 'assets.firebaseAndroid', { fs: noneExist }), /plik nie istnieje/);
  assert.deepEqual(check(base()).errors, []);
  assert.equal(check(base()).config.app.capabilities.localNotifications.enabled, false);
});

test('Firebase: plik musi mieć rozszerzenie .json (schemat)', () => {
  const raw = base({ assets: { firebaseAndroid: 'google-services.txt' } });
  assert.ok(check(raw).errors.some((e) => e.path === 'assets.firebaseAndroid'));
});

test('reguła: architectures – znane wartości, bez powtórzeń, co najmniej jedna (D27)', () => {
  assert.equal(check(base()).config.architectures, undefined);
  assert.deepEqual(check(base({ architectures: ['arm64-v8a', 'x86_64'] })).config.architectures, [
    'arm64-v8a',
    'x86_64',
  ]);
  for (const bad of [['arm64'], [], ['x86', 'x86']]) {
    const { errors } = check(base({ architectures: bad }));
    assert.ok(
      errors.some((e) => e.path.startsWith('architectures')),
      `${JSON.stringify(bad)}: ${JSON.stringify(errors)}`,
    );
  }
});
