import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { main } from '../../src/cli/main.js';

const MPR = fileURLToPath(new URL('../../../../MendixProject/AIAppMobile.mpr', import.meta.url));
let tmp;
let cfgPath;

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb run '));
  cfgPath = path.join(tmp, 'build-config.json');
  await writeFile(
    cfgPath,
    JSON.stringify({
      mendix: { projectFile: MPR, skipMxBuild: true },
      app: {
        appName: 'App',
        appIdentifier: 'com.firma.app',
        appVersion: '1.0.0',
        buildNumber: 1,
        runtimeUrl: 'https://app.firma.pl/',
      },
      signing: { mode: 'unsigned' },
    }),
  );
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

function io(deps) {
  const out = { stdout: '', stderr: '' };
  return {
    out,
    io: {
      stdout: { write: (s) => (out.stdout += s) },
      stderr: { write: (s) => (out.stderr += s) },
      deps,
    },
  };
}

const passingPreflight = {
  nodeVersion: '24.0.0',
  readMendixVersion: async () => '11.17.0',
  env: { JAVA_HOME: '/jdk', ANDROID_HOME: '/sdk' },
  isFile: () => true,
  isDir: () => true,
  exec: async () => ({ code: 0, stdout: '', stderr: 'openjdk version "17.0.1"' }),
  statfs: async () => ({ bsize: 1, bavail: 100 * 1024 ** 3 }),
};

test('mxnb run --dry-run pokazuje kroki i nic nie tworzy', async () => {
  const { out, io: o } = io();
  assert.equal(await main(['run', '-c', cfgPath, '--dry-run'], o), 0, out.stderr);
  assert.match(out.stdout, /\[1\/1\] Sprawdzenie środowiska \(dry-run/);
  assert.match(out.stdout, /zaplanowane kroki: preflight/);
  assert.equal(existsSync(path.join(tmp, 'work')), false);
  assert.equal(existsSync(path.join(tmp, 'dist')), false);
});

test('mxnb run: preflight OK → kod 0, build.log i stan zapisane', async () => {
  const { out, io: o } = io({ preflight: passingPreflight });
  assert.equal(await main(['run', '-c', cfgPath], o), 0, out.stderr + out.stdout);
  assert.match(out.stdout, /✓ Sprawdzenie środowiska/);
  const log = await readFile(path.join(tmp, 'dist', 'build.log'), 'utf8');
  assert.match(log, /\[preflight\] Sprawdzenie środowiska:/);
  const state = JSON.parse(
    await readFile(path.join(tmp, 'work', 'App', '.mxnb', 'state.json'), 'utf8'),
  );
  assert.equal(state.steps.preflight.status, 'done');
  assert.equal(state.outputs.preflight.mendixVersion, '11.17.0');
});

test('mxnb run: preflight z błędem → kod 1, instrukcja naprawy, bez dublowania listy', async () => {
  const { out, io: o } = io({ preflight: { ...passingPreflight, nodeVersion: '20.0.0' } });
  assert.equal(await main(['run', '-c', cfgPath], o), 1);
  const all = out.stdout + out.stderr;
  assert.match(out.stdout, /Node\.js: wymagana wersja ≥ 24.*\n\s+Naprawa: zainstaluj Node\.js/);
  assert.match(out.stderr, /Błąd: środowisko nie spełnia wymagań \(1\)/);
  assert.equal(all.match(/wymagana wersja ≥ 24/g).length, 1);
  assert.equal(out.stdout.includes('--from'), false);
});

test('mxnb run: błędna konfiguracja → komunikat po polsku, kod 1', async () => {
  await writeFile(cfgPath, JSON.stringify({ app: {} }));
  const { out, io: o } = io();
  assert.equal(await main(['run', '-c', cfgPath], o), 1);
  assert.match(out.stderr, /mendix: pole wymagane/);
});
