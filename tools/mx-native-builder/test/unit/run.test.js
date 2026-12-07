import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import * as tar from 'tar';
import { tarballUrl } from '../../src/core/template.js';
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
      workDir: 'work/App',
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
  assert.match(out.stdout, /\[1\/6\] Sprawdzenie środowiska \(dry-run/);
  assert.match(
    out.stdout,
    /zaplanowane kroki: preflight, template, mxbuild, native-deps, assets, configure/,
  );
  assert.equal(existsSync(path.join(tmp, 'work')), false);
  assert.equal(existsSync(path.join(tmp, 'dist')), false);
});

async function fakeTemplateDeps() {
  const src = path.join(tmp, 'tpl');
  await mkdir(path.join(src, 'native-template-21.0.1'), { recursive: true });
  await writeFile(path.join(src, 'native-template-21.0.1', 'package.json'), '{}');
  const file = path.join(tmp, 't.tgz');
  await tar.c({ gzip: true, file, cwd: src }, ['native-template-21.0.1']);
  const fetch = async (url) => {
    if (url.includes('mendix_version.json'))
      return Response.json({ '>=11.17.0': { min: '21.0.0', max: '21.*.*' } });
    if (url.startsWith('https://api.github.com/'))
      return Response.json([{ id: 1, tag_name: 'v21.0.1', draft: false, prerelease: false }]);
    if (url === tarballUrl('v21.0.1')) return new Response(readFileSync(file));
    return new Response('', { status: 404 });
  };
  return { fetch, cacheDir: path.join(tmp, 'cache'), env: {} };
}

test('mxnb run: preflight OK → kod 0, build.log i stan zapisane', async () => {
  const calls = [];
  const configure = {
    run: async (cmd, args, opts) => {
      calls.push([cmd, ...args].join(' '));
      const dir = path.join(opts.cwd, 'node_modules', '@mendix', 'native-mobile-toolkit');
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, 'package.json'), '{"version":"1.0.127"}');
      return { code: 0 };
    },
  };
  const { out, io: o } = io({
    preflight: passingPreflight,
    template: await fakeTemplateDeps(),
    configure,
  });
  assert.equal(await main(['run', '-c', cfgPath], o), 0, out.stderr + out.stdout);
  assert.match(out.stdout, /✓ Sprawdzenie środowiska/);
  const log = await readFile(path.join(tmp, 'dist', 'build.log'), 'utf8');
  assert.match(log, /\[preflight\] Sprawdzenie środowiska:/);
  const state = JSON.parse(
    await readFile(path.join(tmp, 'work', 'App', '.mxnb', 'state.json'), 'utf8'),
  );
  assert.equal(state.steps.preflight.status, 'done');
  assert.equal(state.outputs.preflight.mendixVersion, '11.17.0');
  assert.equal(state.outputs.template.templateVersion, 'v21.0.1');
  assert.equal(state.outputs.mxbuild.copied, 40);
  assert.equal(state.outputs.configure.toolkitVersion, '1.0.127');
  assert.deepEqual(calls, ['npm install --no-audit --no-fund', 'npm run configure']);
  assert.equal(
    await readFile(path.join(tmp, 'work', 'App', '.template_version'), 'utf8'),
    'v21.0.1',
  );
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
