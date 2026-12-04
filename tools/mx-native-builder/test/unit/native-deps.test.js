import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  collectMxBuildDependencies,
  capabilityDependencies,
  mergeDependencies,
  createNativeDepsStep,
  NativeDepsError,
} from '../../src/core/native-deps.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const MPR = here('../../../../MendixProject/AIAppMobile.mpr');
const GOLDEN = here('../golden/AIAppMobile/');
const TEMPLATE = here('../fixtures/template-v21.0.1/');
const KNOWN = JSON.parse(
  await readFile(path.join(TEMPLATE, '.mx/known_dependencies.json'), 'utf8'),
);

let tmp;
let workDir;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb deps '));
  workDir = path.join(tmp, 'work');
  await cp(TEMPLATE, workDir, { recursive: true });
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const ctx = () => ({ outputs: {}, log: () => {}, progress: () => {} });

test('AIAppMobile: .native_dependencies, .dependencies i package.json = golden; known_dependencies usunięty', async () => {
  const step = createNativeDepsStep({
    workDir,
    mendix: { projectFile: MPR },
    app: { capabilities: {} },
  });
  const out = await step.run(ctx());
  assert.deepEqual(out.added, []);
  for (const f of ['.native_dependencies', '.dependencies', 'package.json']) {
    assert.equal(
      await readFile(path.join(workDir, f), 'utf8'),
      await readFile(path.join(GOLDEN, f), 'utf8'),
      f,
    );
  }
  assert.equal(existsSync(path.join(workDir, '.mx', 'known_dependencies.json')), false);
});

test('zbieranie: widgety bez dependencies.json, akcje JS rekurencyjnie, node_modules pominięte', async () => {
  const nativeDir = path.join(tmp, 'native');
  await mkdir(path.join(nativeDir, 'widgets', 'node_modules', 'x'), { recursive: true });
  await mkdir(path.join(nativeDir, 'javascript-actions', 'NanoflowCommons'), { recursive: true });
  await writeFile(
    path.join(nativeDir, 'widgets', 'Maps.json'),
    JSON.stringify({ nativeDependencies: { 'react-native-maps': '1.27.2' } }),
  );
  await writeFile(
    path.join(nativeDir, 'widgets', 'dependencies.json'),
    JSON.stringify({ nativeDependencies: { licencja: '1' } }),
  );
  await writeFile(
    path.join(nativeDir, 'widgets', 'node_modules', 'x', 'a.json'),
    JSON.stringify({ nativeDependencies: { zly: '1' } }),
  );
  await writeFile(
    path.join(nativeDir, 'javascript-actions', 'NanoflowCommons', 'SetStorageItemString.json'),
    '\uFEFF' +
      JSON.stringify({
        nativeDependencies: { '@react-native-async-storage/async-storage': '2.2.0' },
      }),
  );
  const deps = await collectMxBuildDependencies(nativeDir);
  assert.deepEqual(deps, [
    { name: 'react-native-maps', version: '1.27.2', source: 'widgets/Maps.json' },
    {
      name: '@react-native-async-storage/async-storage',
      version: '2.2.0',
      source: 'javascript-actions/NanoflowCommons/SetStorageItemString.json',
    },
  ]);
  assert.deepEqual(await collectMxBuildDependencies(path.join(tmp, 'brak')), []);
});

test('konflikt wersji → błąd ze źródłami', () => {
  assert.throws(
    () =>
      mergeDependencies([
        { name: 'a', version: '1.0.0', source: 'widgets/X.json' },
        { name: 'a', version: '2.0.0', source: 'widgets/Y.json' },
        { name: 'b', version: '1.0.0', source: 'widgets/X.json' },
        { name: 'b', version: '1.0.0', source: 'capability maps' },
      ]),
    (err) => {
      assert.ok(err instanceof NativeDepsError);
      assert.match(err.message, /a: 1\.0\.0 \(widgets\/X\.json\), 2\.0\.0 \(widgets\/Y\.json\)/);
      assert.equal(err.message.includes('b:'), false);
      return true;
    },
  );
});

test('push włączony → pakiety Firebase w wersjach z known_dependencies.json', async () => {
  const deps = capabilityDependencies(
    { pushNotifications: { enabled: true }, maps: { enabled: false } },
    KNOWN,
  );
  assert.deepEqual(
    deps.map((d) => `${d.name}@${d.version}`),
    ['@react-native-firebase/app@20.1.0', '@react-native-firebase/messaging@20.1.0'],
  );

  const step = createNativeDepsStep({
    workDir,
    mendix: { projectFile: MPR },
    app: { capabilities: { pushNotifications: { enabled: true }, crashlytics: { enabled: true } } },
  });
  const out = await step.run(ctx());
  assert.deepEqual(out.added.sort(), [
    '@react-native-firebase/app',
    '@react-native-firebase/crashlytics',
    '@react-native-firebase/messaging',
  ]);
  const nd = JSON.parse(await readFile(path.join(workDir, '.native_dependencies'), 'utf8'));
  assert.equal(nd['@react-native-firebase/app'], '20.1.0');
  const pkg = JSON.parse(await readFile(path.join(workDir, 'package.json'), 'utf8'));
  const names = Object.keys(pkg.dependencies);
  assert.deepEqual(names, [...names].sort());
  assert.equal(pkg.dependencies['@react-native-firebase/messaging'], '20.1.0');
});

test('capability bez known_dependencies.json → błąd z podpowiedzią', async () => {
  await rm(path.join(workDir, '.mx', 'known_dependencies.json'));
  const step = createNativeDepsStep({
    workDir,
    mendix: { projectFile: MPR },
    app: { capabilities: { maps: { enabled: true } } },
  });
  await assert.rejects(step.run(ctx()), /od kroku template/);
});

test('zmiana wersji pakietu z szablonu → ostrzeżenie', async () => {
  const nativeDir = path.join(tmp, 'proj', 'deployment', 'native', 'widgets');
  await mkdir(nativeDir, { recursive: true });
  await writeFile(
    path.join(nativeDir, 'W.json'),
    JSON.stringify({ nativeDependencies: { 'react-native-device-info': '16.0.0' } }),
  );
  const logs = [];
  const step = createNativeDepsStep({
    workDir,
    mendix: { projectFile: path.join(tmp, 'proj', 'A.mpr') },
    app: { capabilities: {} },
  });
  const out = await step.run({ ...ctx(), log: (m, l) => logs.push(`${l}:${m}`) });
  assert.deepEqual(out.changed, ['react-native-device-info']);
  assert.ok(logs.some((l) => l.startsWith('warn:') && l.includes('15.0.2 → 16.0.0')));
});
