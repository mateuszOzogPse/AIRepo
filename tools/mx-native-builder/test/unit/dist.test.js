import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createDistStep,
  formatChecksums,
  sha256File,
  validateReport,
  buildReport,
} from '../../src/core/dist.js';

let tmp;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb dist '));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const sha = (s) => createHash('sha256').update(s).digest('hex');
const CERT = 'ce747e22190d86e6763d0c4fad029f0d10e15ebd1dc2ca7ee8a93cdab9180306';

const config = () => ({
  outputDir: path.join(tmp, 'dist'),
  mendix: { projectFile: 'C:\\src\\App.mpr', skipMxBuild: false },
  app: {
    appName: 'App',
    appIdentifier: 'com.firma.app',
    appVersion: '1.4.0',
    buildNumber: 12,
    runtimeUrl: 'https://app.firma.pl/',
  },
});

async function gradleOutputs({ aab = false, debug = true } = {}) {
  const out = path.join(tmp, 'work', 'outputs');
  await mkdir(out, { recursive: true });
  const files = {
    releaseApk: ['app-appstore-release-unsigned.apk', 'RELEASE'],
    ...(debug ? { debugApk: ['app-appstore-debug.apk', 'DEBUG'] } : {}),
    ...(aab ? { releaseAab: ['app-appstore-release.aab', 'AAB'] } : {}),
  };
  const res = { tasks: ['assembleAppstoreRelease', ...(debug ? ['assembleAppstoreDebug'] : [])] };
  for (const [k, [name, content]] of Object.entries(files)) {
    await writeFile(path.join(out, name), content);
    res[k] = path.join(out, name);
  }
  return res;
}

const baseOutputs = (gradle, extra = {}) => ({
  preflight: { mendixVersion: '11.17.0' },
  template: { templateVersion: 'v21.0.1' },
  mxbuild: { copied: 40, skipped: false },
  'native-deps': { dependencies: { 'react-native-device-info': '15.0.2' } },
  configure: { toolkitVersion: '1.0.127', npmInstall: 'skipped' },
  gradle,
  ...extra,
});

const steps = () => [
  {
    id: 'preflight',
    title: 'Sprawdzenie środowiska',
    status: 'done',
    durationMs: 120,
    startedAt: 'a',
    finishedAt: 'b',
  },
  { id: 'dist', title: 'Katalog wynikowy i raport', status: 'running', startedAt: 'c' },
];

const run = (cfg, outputs) =>
  createDistStep(cfg, { now: () => new Date('2026-12-07T10:00:00Z') }).run({
    outputs,
    steps,
    log: () => {},
  });

test('bez podpisu: release-unsigned.apk, debug.apk, sumy i raport zgodny ze schematem', async () => {
  const cfg = config();
  const res = await run(
    cfg,
    baseOutputs(await gradleOutputs(), {
      signing: { sign: false, reason: 'opcja --unsigned' },
      sign: { signed: false },
    }),
  );
  const dir = path.join(tmp, 'dist', 'App', '1.4.0-b12');
  assert.equal(res.dir, dir);
  assert.deepEqual((await readdir(dir)).sort(), [
    'build-report.json',
    'checksums.sha256',
    'debug.apk',
    'release-unsigned.apk',
  ]);
  assert.equal(await readFile(path.join(dir, 'release-unsigned.apk'), 'utf8'), 'RELEASE');
  assert.equal(
    await readFile(path.join(dir, 'checksums.sha256'), 'utf8'),
    `${sha('RELEASE')}  release-unsigned.apk\n${sha('DEBUG')}  debug.apk\n`,
  );
  const report = JSON.parse(await readFile(path.join(dir, 'build-report.json'), 'utf8'));
  assert.deepEqual(validateReport(report), []);
  assert.equal(report.createdAt, '2026-12-07T10:00:00.000Z');
  assert.deepEqual(report.app, {
    appName: 'App',
    appIdentifier: 'com.firma.app',
    versionName: '1.4.0',
    versionCode: 12,
    runtimeUrl: 'https://app.firma.pl/',
  });
  assert.equal(report.mendix.version, '11.17.0');
  assert.equal(report.template.version, 'v21.0.1');
  assert.equal(report.toolkit.version, '1.0.127');
  assert.deepEqual(report.nativeDependencies, { 'react-native-device-info': '15.0.2' });
  assert.deepEqual(report.signing, { signed: false, reason: 'opcja --unsigned' });
  assert.deepEqual(report.steps[0], steps()[0]);
  // T3.8: dist w raporcie jest zakończony (raport powstaje w trakcie tego kroku)
  assert.equal(report.steps[1].status, 'done');
  assert.equal(report.steps[1].finishedAt, '2026-12-07T10:00:00.000Z');
  assert.equal(report.artifacts[0].size, 7);
});

test('z podpisem i AAB: komplet plików, odcisk w raporcie; ponowny build bez podpisu usuwa podpisane pliki', async () => {
  const cfg = config();
  const dir = path.join(tmp, 'dist', 'App', '1.4.0-b12');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'release-signed.apk'), 'SIGNED');
  await writeFile(path.join(dir, 'release-signed.aab'), 'SIGNED-AAB');
  const gradle = await gradleOutputs({ aab: true });
  await run(
    cfg,
    baseOutputs(gradle, {
      signing: {
        sign: true,
        reason: 'hasła ze zmiennych',
        keystore: 'C:\\k.jks',
        alias: 'app',
        certSha256: 'CE:74',
      },
      sign: {
        signed: true,
        apk: path.join(dir, 'release-signed.apk'),
        aab: path.join(dir, 'release-signed.aab'),
        certSha256: CERT,
        certDn: 'CN=Firma',
        schemes: { v2: true, v3: true },
        buildTools: '37.0.0',
      },
    }),
  );
  assert.deepEqual((await readdir(dir)).sort(), [
    'build-report.json',
    'checksums.sha256',
    'debug.apk',
    'release-signed.aab',
    'release-signed.apk',
    'release-unsigned.aab',
    'release-unsigned.apk',
  ]);
  const report = JSON.parse(await readFile(path.join(dir, 'build-report.json'), 'utf8'));
  assert.deepEqual(validateReport(report), []);
  assert.equal(report.signing.signed, true);
  assert.equal(report.signing.certSha256, CERT);
  assert.equal(report.build.buildTools, '37.0.0');
  assert.equal(report.build.aab, true);
  assert.equal(report.build.npmInstall, 'skipped');
  assert.deepEqual(
    report.artifacts.map((a) => [a.file, a.signed]),
    [
      ['release-unsigned.apk', false],
      ['release-signed.apk', true],
      ['debug.apk', false],
      ['release-unsigned.aab', false],
      ['release-signed.aab', true],
    ],
  );
  for (const a of report.artifacts) {
    assert.equal(a.sha256, await sha256File(path.join(dir, a.file)));
  }

  // ta sama wersja, teraz bez podpisu i bez AAB → pozostałości usunięte
  await run(cfg, baseOutputs(await gradleOutputs(), { sign: { signed: false } }));
  assert.deepEqual((await readdir(dir)).sort(), [
    'build-report.json',
    'checksums.sha256',
    'debug.apk',
    'release-unsigned.apk',
  ]);
});

test('domyślnie (D8) tylko release: jeden artefakt, raport zgodny ze schematem; stary debug.apk usunięty', async () => {
  const cfg = config();
  const dir = path.join(tmp, 'dist', 'App', '1.4.0-b12');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'debug.apk'), 'OLD-DEBUG');
  const res = await run(
    cfg,
    baseOutputs(await gradleOutputs({ debug: false }), {
      signing: { sign: false, reason: 'signing.mode = unsigned' },
      sign: { signed: false },
    }),
  );
  assert.equal(res.dir, dir);
  assert.deepEqual((await readdir(dir)).sort(), [
    'build-report.json',
    'checksums.sha256',
    'release-unsigned.apk',
  ]);
  const report = JSON.parse(await readFile(path.join(dir, 'build-report.json'), 'utf8'));
  assert.deepEqual(validateReport(report), []);
  assert.equal(report.build.debug, false);
  assert.deepEqual(
    report.artifacts.map((a) => a.file),
    ['release-unsigned.apk'],
  );
});

test('validateReport wykrywa błędy; brak wyników Gradle → błąd kroku', async () => {
  const r = buildReport({ config: config(), outputs: {}, artifacts: [], steps: [] });
  const errors = validateReport(r);
  assert.ok(errors.some((e) => /artifacts/.test(e)));
  await assert.rejects(run(config(), {}), /brak wyników kroku gradle/);
});

test('formatChecksums: format sha256sum', () => {
  assert.equal(
    formatChecksums([
      { file: 'a.apk', sha256: 'ab' },
      { file: 'b.aab', sha256: 'cd' },
    ]),
    'ab  a.apk\ncd  b.aab\n',
  );
});
