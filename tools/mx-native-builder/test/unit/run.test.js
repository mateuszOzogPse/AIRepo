import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, mkdir, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import * as tar from 'tar';
import { tarballUrl } from '../../src/core/template.js';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { main } from '../../src/cli/main.js';
import { validateReport } from '../../src/core/dist.js';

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
      deps: { stateDir: path.join(tmp, 'state'), ...deps },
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
  assert.match(out.stdout, /\[1\/11\] Sprawdzenie środowiska \(dry-run/);
  assert.match(
    out.stdout,
    /zaplanowane kroki: preflight, signing, template, mxbuild, native-deps, assets, configure, sync, gradle, sign, dist/,
  );
  assert.equal(existsSync(path.join(tmp, 'work')), false);
  assert.equal(existsSync(path.join(tmp, 'dist')), false);
});

async function fakeTemplateDeps() {
  const src = path.join(tmp, 'tpl');
  await mkdir(path.join(src, 'native-template-21.0.1'), { recursive: true });
  await writeFile(path.join(src, 'native-template-21.0.1', 'package.json'), '{}');
  await mkdir(path.join(src, 'native-template-21.0.1', 'android'));
  for (const f of ['gradlew', 'gradlew.bat'])
    await writeFile(path.join(src, 'native-template-21.0.1', 'android', f), '');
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
  const gradle = {
    run: async (cmd, args, opts) => {
      calls.push(`gradlew ${args.join(' ')}`);
      const outs = path.join(opts.cwd, 'app', 'build', 'outputs');
      for (const [dir, f] of [
        ['apk/appstore/release', 'app-appstore-release-unsigned.apk'],
        ['apk/appstore/debug', 'app-appstore-debug.apk'],
        ['bundle/appstoreRelease', 'app-appstore-release.aab'],
      ]) {
        await mkdir(path.join(outs, dir), { recursive: true });
        await writeFile(path.join(outs, dir, f), 'apk');
      }
      opts.onLine('BUILD SUCCESSFUL in 1s');
      return { code: 0 };
    },
  };
  const { out, io: o } = io({
    preflight: passingPreflight,
    template: await fakeTemplateDeps(),
    configure,
    gradle,
  });
  assert.equal(
    await main(['run', '-c', cfgPath, '--aab', '--debug', '--arch', 'arm64-v8a, x86_64'], o),
    0,
    out.stderr + out.stdout,
  );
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
  assert.deepEqual(calls, [
    'npm install --no-audit --no-fund',
    'npm run configure',
    'gradlew assembleAppstoreRelease assembleAppstoreDebug bundleAppstoreRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --no-daemon --no-configure-on-demand --console=plain',
  ]);
  assert.match(state.outputs.gradle.releaseApk, /app-appstore-release-unsigned\.apk$/);
  assert.match(state.outputs.gradle.releaseAab, /app-appstore-release\.aab$/);
  assert.deepEqual(state.outputs.sign, { signed: false });
  assert.match(out.stdout, /Podpis pominięty \(signing.mode = unsigned\)/);
  assert.match(out.stdout, /BUILD SUCCESSFUL/);
  const dist = path.join(tmp, 'dist', 'App', '1.0.0-b1');
  assert.deepEqual((await readdir(dist)).sort(), [
    'build-report.json',
    'build.log',
    'checksums.sha256',
    'debug.apk',
    'release-unsigned.aab',
    'release-unsigned.apk',
  ]);
  const report = JSON.parse(await readFile(path.join(dist, 'build-report.json'), 'utf8'));
  assert.deepEqual(validateReport(report), []);
  assert.equal(report.template.version, 'v21.0.1');
  assert.equal(report.toolkit.version, '1.0.127');
  assert.equal(report.signing.signed, false);
  assert.equal(report.build.debug, true);
  assert.deepEqual(report.build.architectures, ['arm64-v8a', 'x86_64']);
  assert.equal(report.build.npmInstall, 'done');
  assert.deepEqual(
    report.steps.map((x) => x.id),
    [
      'preflight',
      'signing',
      'template',
      'mxbuild',
      'native-deps',
      'assets',
      'configure',
      'sync',
      'gradle',
      'sign',
      'dist',
    ],
  );
  // T3.8: raport – dist zakończony, synchronizacja pełna przy pierwszym buildzie
  assert.equal(report.steps.at(-1).status, 'done');
  assert.equal(report.build.sync.mode, 'full');
  assert.ok(report.build.sync.added > 0);
  const distLog = await readFile(path.join(dist, 'build.log'), 'utf8');
  assert.match(distLog, /Gotowe\. Wyniki:/);
  assert.match(out.stdout, /Gotowe\. Wyniki: .*1\.0\.0-b1/);
  assert.equal(
    await readFile(path.join(tmp, 'work', 'App', '.template_version'), 'utf8'),
    'v21.0.1',
  );
});

test('mxnb run: preflight z błędem → kod 1, instrukcja naprawy, bez dublowania listy', async () => {
  const { out, io: o } = io({ preflight: { ...passingPreflight, nodeVersion: '20.0.0' } });
  assert.equal(await main(['run', '-c', cfgPath], o), 1);
  const all = out.stdout + out.stderr;
  assert.match(
    out.stdout,
    /Node\.js: wymagana wersja ≥ 22\.13\.0.*\n\s+Naprawa: zainstaluj Node\.js/,
  );
  assert.match(out.stderr, /Błąd: środowisko nie spełnia wymagań \(1\)/);
  assert.equal(all.match(/wymagana wersja ≥ 22\.13\.0/g).length, 1);
  assert.equal(out.stdout.includes('--from'), false);
});

test('mxnb run: błędna konfiguracja → komunikat po polsku, kod 1', async () => {
  await writeFile(cfgPath, JSON.stringify({ app: {} }));
  const { out, io: o } = io();
  assert.equal(await main(['run', '-c', cfgPath], o), 1);
  assert.match(out.stderr, /mendix: pole wymagane/);
});

async function withKeystore(mode) {
  const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
  await writeFile(path.join(tmp, 'app.jks'), 'atrapa');
  cfg.signing = { mode, keystore: 'app.jks', alias: 'app' };
  await writeFile(cfgPath, JSON.stringify(cfg));
}

test('mxnb run: --sign i --unsigned razem → błąd użycia', async () => {
  const { out, io: o } = io();
  assert.equal(await main(['run', '-c', cfgPath, '--sign', '--unsigned'], o), 2);
  assert.match(out.stderr, /nie można używać razem/);
});

test('mxnb run: --arch z nieznaną albo pustą architekturą → błąd użycia (kod 2)', async () => {
  for (const [arch, re] of [
    ['arm64', /nieznana architektura arm64/],
    [' , ', /co najmniej jedną/],
  ]) {
    const { out, io: o } = io();
    assert.equal(await main(['run', '-c', cfgPath, '--dry-run', '--arch', arch], o), 2);
    assert.match(out.stderr, re);
  }
});

test('mxnb run: ask bez haseł w trybie nieinteraktywnym → błąd przed MxBuild, bez --from', async () => {
  await withKeystore('ask');
  const saved = process.env.MXNB_KEYSTORE_PASS;
  delete process.env.MXNB_KEYSTORE_PASS;
  try {
    const { out, io: o } = io({ preflight: passingPreflight, signing: { env: {} } });
    o.interactive = false;
    assert.equal(await main(['run', '-c', cfgPath], o), 1);
    assert.match(out.stderr, /Błąd: podpis: brak hasła do keystore.*nieinteraktywny/s);
    assert.match(out.stdout, /\[2\/11\] Decyzja o podpisie/);
    assert.equal(out.stdout.includes('[3/11]'), false, 'szablon/MxBuild nie mogą ruszyć');
    assert.equal(out.stdout.includes('--from'), false);
  } finally {
    if (saved !== undefined) process.env.MXNB_KEYSTORE_PASS = saved;
  }
});

test('mxnb run: menu podpisu w terminalu – wybór „przerwij” → kod 1', async () => {
  await withKeystore('sign');
  const { createScriptedPrompter } = await import('../../src/cli/prompter.js');
  const { out, io: o } = io({ preflight: passingPreflight, signing: { env: {} } });
  o.interactive = true;
  o.prompter = createScriptedPrompter({ signingChoice: 'abort' });
  assert.equal(await main(['run', '-c', cfgPath], o), 1);
  assert.match(out.stderr, /przerwano na życzenie użytkownika/);
});

test('mxnb run: hasło ze zmiennej nie trafia do konsoli, build.log ani state.json', async () => {
  await withKeystore('ask');
  const secret = 'Sup3r-Tajne!';
  const { out, io: o } = io({
    preflight: passingPreflight,
    signing: {
      env: { MXNB_KEYSTORE_PASS: secret },
      verify: async (d, ctx) => {
        ctx.log(`keytool -storepass ${d.secrets.storePass}`);
        return { verified: true };
      },
    },
    template: {
      fetch: async () => new Response('', { status: 500 }),
      gitLsRemote: async () => {
        throw new Error('offline');
      },
      cacheDir: path.join(tmp, 'cache'),
      env: {},
    },
  });
  o.interactive = false;
  await main(['run', '-c', cfgPath], o);
  assert.match(out.stdout, /Podpis: TAK/);
  const log = await readFile(path.join(tmp, 'dist', 'build.log'), 'utf8');
  const state = await readFile(path.join(tmp, 'work', 'App', '.mxnb', 'state.json'), 'utf8');
  for (const text of [out.stdout, out.stderr, log, state]) {
    assert.equal(text.includes(secret), false);
  }
  assert.match(log, /keytool -storepass \*\*\*/);
  assert.equal(JSON.parse(state).outputs.signing.verified, true);
});

test('mxnb run: złe hasło keystore → komunikat i stop przed szablonem/MxBuild', async () => {
  await withKeystore('sign');
  const { out, io: o } = io({
    preflight: passingPreflight,
    signing: { env: { MXNB_KEYSTORE_PASS: 'zle-haslo-123' } },
    keystore: {
      isFile: () => true,
      run: async () => ({
        code: 1,
        stdout: '',
        stderr: 'keytool error: java.io.IOException: keystore password was incorrect',
      }),
    },
  });
  o.interactive = false;
  assert.equal(await main(['run', '-c', cfgPath], o), 1);
  assert.match(out.stderr, /Błąd: keystore: nieprawidłowe hasło keystore .*MXNB_KEYSTORE_PASS/);
  assert.equal(out.stdout.includes('[3/11]'), false);
  assert.equal((out.stdout + out.stderr).includes('zle-haslo-123'), false);
});

test('mxnb run: --strict-version przy powtórzonym numerze → błąd przed krokami; --bump zapisuje numer', async () => {
  const { recordBuild } = await import('../../src/core/build-number.js');
  await recordBuild(path.join(tmp, 'state'), {
    appIdentifier: 'com.firma.app',
    buildNumber: 1,
    appVersion: '1.0.0',
  });
  let r = io();
  assert.equal(await main(['run', '-c', cfgPath, '--strict-version'], r.io), 1);
  assert.match(
    r.out.stderr,
    /numer builda 1 nie jest większy od ostatnio zbudowanego.*--strict-version/s,
  );
  assert.equal(r.out.stdout.includes('[1/11]'), false);

  r = io();
  assert.equal(await main(['run', '-c', cfgPath, '--dry-run', '--bump'], r.io), 0);
  assert.equal(
    JSON.parse(await readFile(cfgPath, 'utf8')).app.buildNumber,
    1,
    'dry-run nie zapisuje',
  );

  r = io({ preflight: { ...passingPreflight, nodeVersion: '20.0.0' } });
  assert.equal(await main(['run', '-c', cfgPath, '--bump', '--strict-version'], r.io), 1);
  assert.match(r.out.stdout, /Numer builda: 1 → 2/);
  assert.equal(JSON.parse(await readFile(cfgPath, 'utf8')).app.buildNumber, 2);
});
