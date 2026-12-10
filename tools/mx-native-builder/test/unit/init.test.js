import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, copyFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { initCommand, runInitWizard, defaultIdentifier } from '../../src/cli/init.js';
import { createScriptedPrompter, createReadlinePrompter } from '../../src/cli/prompter.js';
import { loadConfig } from '../../src/config/config.js';
import { serializeTemplateConfig } from '../../src/core/template-config.js';
import { main } from '../../src/cli/main.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const MPR = here('../../../../MendixProject/AIAppMobile.mpr');
const GOLDEN_CONFIG_TEXT = readFileSync(here('../golden/AIAppMobile/config.json'), 'utf8');

let tmp;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb init '));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

function sink() {
  const s = { text: '', write: (x) => (s.text += x) };
  return s;
}

// Odpowiedzi odpowiadające ustawieniom AIAppMobile w Native Mobile Builder (wszystko poza tym – domyślne)
const AIAPP_ANSWERS = {
  projectFile: MPR,
  appVersion: '1.1.1',
  orientation: ['portrait', 'landscape'],
  signingMode: 'unsigned',
};

test('kreator z danymi AIAppMobile → config.json identyczny bajtowo z golden', async () => {
  const configPath = path.join(tmp, 'nowy katalog', 'build-config.json');
  const out = sink();
  const prompter = createScriptedPrompter(AIAPP_ANSWERS);
  const code = await initCommand({ configPath, prompter, stdout: out, stderr: out });
  assert.equal(code, 0, out.text);
  const { config } = await loadConfig(configPath);
  assert.equal(serializeTemplateConfig(config), GOLDEN_CONFIG_TEXT);
  // domyślne jak w builderze
  const raw = JSON.parse(await readFile(configPath, 'utf8'));
  assert.equal(raw.app.appName, 'AIAppMobile');
  assert.equal(raw.app.appIdentifier, 'myapp.aiappmobile');
  assert.deepEqual(raw.app.bundleName, { main: 'AIAppMobile', dev: 'AIAppMobileDev' });
  assert.equal(raw.app.hermesEnabled, true);
  assert.equal(raw.app.permissions, undefined, 'domyślne uprawnienia nie są zapisywane jawnie');
  assert.match(out.text, /Ostrzeżenie: app\.runtimeUrl/);
});

test('kreator pyta o sekcje jak builder (kolejność pytań)', async () => {
  const p = createScriptedPrompter({ ...AIAPP_ANSWERS, signingMode: 'ask' });
  await runInitWizard(p, { configDir: tmp, platform: 'linux' });
  assert.deepEqual(p.asked, [
    'projectFile',
    'appName',
    'appIdentifier',
    'bundleNameMain',
    'bundleNameDev',
    'appVersion',
    'buildNumber',
    'runtimeUrl',
    'deviceTarget',
    'orientation',
    'hermesEnabled',
    'capabilities',
    'permissions',
    'icon',
    'splash',
    'fonts',
    'signingMode',
    'keystore',
    'workDir',
    'javaHomeMxbuild',
    'javaHomeGradle',
    'architectures',
  ]);
});

test('domyślny plik .mpr z katalogu konfiguracji, nazwa i identyfikator z nazwy projektu', async () => {
  await copyFile(MPR, path.join(tmp, 'Moja Apka.mpr'));
  const cfg = await runInitWizard(createScriptedPrompter({ signingMode: 'unsigned' }), {
    configDir: tmp,
    platform: 'linux',
  });
  assert.equal(cfg.mendix.projectFile, 'Moja Apka.mpr');
  assert.equal(cfg.app.appName, 'Moja Apka');
  assert.equal(cfg.app.appIdentifier, 'myapp.mojaapka');
  assert.equal(cfg.workDir, 'work/MojaApka');
  assert.equal(defaultIdentifier('123 App'), 'myapp.app123app');
});

test('wybrane capabilities, uprawnienia, podpis i JDK', async () => {
  const keystore = path.join(tmp, 'k.jks');
  await writeFile(keystore, 'x');
  const gs = path.join(tmp, 'google-services.json');
  await writeFile(
    gs,
    JSON.stringify({
      client: [{ client_info: { android_client_info: { package_name: 'myapp.aiappmobile' } } }],
    }),
  );
  const cfg = await runInitWizard(
    createScriptedPrompter({
      projectFile: MPR,
      capabilities: ['deepLink', 'pushNotifications'],
      deepLinkScheme: 'mojaapka',
      firebaseAndroid: gs,
      permissions: ['android.permission.CAMERA'],
      signingMode: 'sign',
      keystore,
      alias: 'klucz',
      javaHomeGradle: tmp,
    }),
    { configDir: tmp, platform: 'linux' },
  );
  assert.equal(cfg.app.capabilities.deepLink.enabled, true);
  assert.equal(cfg.app.capabilities.deepLink.value, 'mojaapka');
  assert.equal(cfg.app.capabilities.pushNotifications.enabled, true);
  // jak builder: push → lokalne powiadomienia i Firebase (Android) z plikiem
  assert.equal(cfg.app.capabilities.localNotifications.enabled, true);
  assert.equal(cfg.app.capabilities.firebaseAndroid.enabled, true);
  assert.equal(cfg.assets.firebaseAndroid, gs);
  const android = cfg.app.permissions.filter((x) => x.platform === 'android').map((x) => x.name);
  assert.deepEqual(android, [
    'android.permission.CAMERA',
    'android.permission.INTERNET',
    'android.permission.SYSTEM_ALERT_WINDOW',
  ]);
  assert.equal(cfg.app.permissions.filter((x) => x.platform === 'ios').length, 3);
  assert.deepEqual(cfg.signing, { mode: 'sign', keystore, alias: 'klucz' });
  assert.deepEqual(cfg.javaHome, { gradle: tmp });
});

test('niepoprawne odpowiedzi są odrzucane przez walidację pytań', async () => {
  for (const [id, value] of [
    ['appIdentifier', 'zly'],
    ['appVersion', '1.0'],
    ['buildNumber', '0'],
    ['runtimeUrl', 'ftp://x'],
    ['projectFile', path.join(tmp, 'brak.mpr')],
  ]) {
    const answers = { projectFile: MPR, [id]: value };
    await assert.rejects(
      runInitWizard(createScriptedPrompter(answers), { configDir: tmp }),
      new RegExp(`Odpowiedź na ${id}`),
    );
  }
});

test('istniejący plik: odmowa nadpisania nic nie zmienia', async () => {
  const configPath = path.join(tmp, 'build-config.json');
  await writeFile(configPath, '{"stary": true}');
  const out = sink();
  const code = await initCommand({
    configPath,
    prompter: createScriptedPrompter({ overwrite: false }),
    stdout: out,
    stderr: out,
  });
  assert.equal(code, 1);
  assert.equal(await readFile(configPath, 'utf8'), '{"stary": true}');
});

test('mxnb init z wejściem potokowym (readline): ponowienie pytania po złej odpowiedzi', async () => {
  const configPath = path.join(tmp, 'build-config.json');
  const answers = [
    MPR, // projectFile
    '', // appName
    'zly', // appIdentifier – odrzucony
    'com.firma.apka', // appIdentifier
    '', // bundle main
    '', // bundle dev
    '2.0.0', // appVersion
    '', // buildNumber
    'https://apka.firma.pl/', // runtimeUrl
    '1,2', // deviceTarget
    '', // orientation
    'n', // hermes
    '', // capabilities
    '', // permissions
    '', // icon
    '', // splash
    '', // fonts
    '3', // signing: unsigned
    '', // workDir
    '', // JDK mxbuild
    '', // JDK gradle
    '-', // architektury: żadna – odrzucone
    '2,4', // architektury: arm64-v8a, x86_64
  ];
  const stdin = new PassThrough();
  stdin.end(answers.join('\n') + '\n');
  const out = sink();
  const err = sink();
  const code = await main(['init', '--config', configPath], { stdin, stdout: out, stderr: err });
  assert.equal(code, 0, err.text + out.text);
  assert.match(out.text, /✗ Format a\.b/);
  const raw = JSON.parse(await readFile(configPath, 'utf8'));
  assert.equal(raw.app.appIdentifier, 'com.firma.apka');
  assert.deepEqual(raw.app.deviceTarget, { phone: true, tablet: true });
  assert.equal(raw.app.hermesEnabled, false);
  assert.equal(raw.signing.mode, 'unsigned');
  assert.match(out.text, /Wybierz co najmniej jedną architekturę/);
  assert.deepEqual(raw.architectures, ['arm64-v8a', 'x86_64']);
});

test('mxnb init: koniec wejścia w trakcie → przerwanie z kodem 1', async () => {
  const stdin = new PassThrough();
  stdin.end(`${MPR}\n`);
  const out = sink();
  const err = sink();
  const code = await main(['init', '--config', path.join(tmp, 'b.json')], {
    stdin,
    stdout: out,
    stderr: err,
  });
  assert.equal(code, 1);
  assert.match(err.text, /Przerwano/);
});

test('readline prompter: confirm, select i multiselect z walidacją', async () => {
  const input = new PassThrough();
  input.end(['x', 't', '9', '2', '5', '2,1'].join('\n') + '\n');
  const output = sink();
  const p = createReadlinePrompter({ input, output });
  assert.equal(await p.confirm({ id: 'c', message: 'OK?' }), true);
  const choices = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
  ];
  assert.equal(await p.select({ id: 's', message: 'Wybór', choices }), 'b');
  assert.deepEqual(await p.multiselect({ id: 'm', message: 'Wiele', choices }), ['a', 'b']);
  p.close();
  assert.match(output.text, /Odpowiedz t/);
  assert.match(output.text, /Podaj liczbę od 1 do 2/);
  assert.match(output.text, /Podaj numery od 1 do 2/);
});

test('readline prompter: password w terminalu bez echa, puste odrzucone (chyba że optional)', async () => {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const output = sink();
  output.isTTY = true;
  output.columns = 80;
  output.on = () => output;
  output.removeListener = () => output;
  const p = createReadlinePrompter({ input, output });
  const pending = p.password({ id: 'pw', message: 'Hasło' });
  input.write('\r');
  input.write('Tajne Haslo1\r');
  assert.equal(await pending, 'Tajne Haslo1');
  const opt = p.password({ id: 'pw2', message: 'Hasło 2', optional: true });
  input.write('\r');
  assert.equal(await opt, '');
  p.close();
  assert.equal(output.text.includes('Tajne'), false, output.text);
  assert.match(output.text, /Wartość wymagana/);
});

test('readline prompter w terminalu: odświeżenie linii pokazuje treść pytania, nie „> ”', async () => {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const output = sink();
  output.isTTY = true;
  output.columns = 80;
  output.on = () => output;
  output.removeListener = () => output;
  const p = createReadlinePrompter({ input, output });
  const pending = p.text({ id: 'appName', message: 'Nazwa aplikacji', default: 'AIAppMobile' });
  input.write('AIMobx');
  input.write('\x7f'); // Backspace → readline przerysowuje linię
  input.write('ile\r');
  assert.equal(await pending, 'AIMobile');
  p.close();
  assert.equal(output.text.includes('> '), false, JSON.stringify(output.text));
  assert.ok(
    output.text.split('Nazwa aplikacji [AIAppMobile]: ').length >= 3,
    JSON.stringify(output.text),
  );
});

test('readline prompter w terminalu: hasło – po przerysowaniu linii pytanie zostaje, znaki nie', async () => {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const output = sink();
  output.isTTY = true;
  output.columns = 80;
  output.on = () => output;
  output.removeListener = () => output;
  const p = createReadlinePrompter({ input, output });
  const pending = p.password({ id: 'pw', message: 'Hasło keystore' });
  input.write('Tajnx');
  input.write('\x7f'); // Backspace → readline przerysowuje linię
  input.write('e1\r');
  assert.equal(await pending, 'Tajne1');
  p.close();
  assert.equal(output.text.includes('Taj'), false, JSON.stringify(output.text));
  assert.ok(output.text.split('Hasło keystore: ').length >= 3, JSON.stringify(output.text));
});

test('kreator: wszystkie architektury (domyślnie) → pole pomijane; wybrane → zapisane w kolejności', async () => {
  const all = await runInitWizard(createScriptedPrompter({ ...AIAPP_ANSWERS }), {
    configDir: tmp,
    platform: 'linux',
  });
  assert.equal(all.architectures, undefined);
  const one = await runInitWizard(
    createScriptedPrompter({ ...AIAPP_ANSWERS, architectures: ['x86_64', 'arm64-v8a'] }),
    { configDir: tmp, platform: 'linux' },
  );
  assert.deepEqual(one.architectures, ['arm64-v8a', 'x86_64']);
  await assert.rejects(
    runInitWizard(createScriptedPrompter({ ...AIAPP_ANSWERS, architectures: [] }), {
      configDir: tmp,
      platform: 'linux',
    }),
    /co najmniej jedną architekturę/,
  );
});
