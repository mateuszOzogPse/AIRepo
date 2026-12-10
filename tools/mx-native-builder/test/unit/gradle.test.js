import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createGradleStep,
  gradleArgs,
  locateOutputs,
  summarizeGradleFailure,
  compactBlock,
  failureHint,
  GradleError,
} from '../../src/core/gradle.js';

let tmp;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb gradle '));
  await mkdir(path.join(tmp, 'android'), { recursive: true });
  await writeFile(path.join(tmp, 'android', 'gradlew.bat'), '@echo off\r\n');
  await writeFile(path.join(tmp, 'android', 'gradlew'), '#!/bin/sh\n');
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const OUT = {
  release: ['apk/appstore/release', 'app-appstore-release-unsigned.apk'],
  debug: ['apk/appstore/debug', 'app-appstore-debug.apk'],
  aab: ['bundle/appstoreRelease', 'app-appstore-release.aab'],
};
async function makeOutputs(keys = ['release', 'debug']) {
  for (const k of keys) {
    const [dir, f] = OUT[k];
    const d = path.join(tmp, 'android', 'app', 'build', 'outputs', ...dir.split('/'));
    await mkdir(d, { recursive: true });
    await writeFile(path.join(d, f), 'x');
  }
}

function ctx(extra = {}) {
  const logs = [];
  const progress = [];
  return {
    logs,
    progress,
    ctx: {
      workDir: tmp,
      outputs: {},
      log: (m, level = 'info') => logs.push([level, m]),
      progress: (p) => progress.push(p.message),
      ...extra,
    },
  };
}

test('gradleArgs: zadania wg D8 (domyślnie tylko release), --debug i --aab dodają zadania', () => {
  assert.deepEqual(gradleArgs(), [
    'assembleAppstoreRelease',
    '--no-daemon',
    '--no-configure-on-demand',
    '--console=plain',
  ]);
  assert.ok(gradleArgs({ aab: true }).includes('bundleAppstoreRelease'));
  assert.deepEqual(gradleArgs({ debug: true }).slice(0, 2), [
    'assembleAppstoreRelease',
    'assembleAppstoreDebug',
  ]);
});

const FAILURE_ONE = `
> Task :app:compileAppstoreReleaseKotlin FAILED

FAILURE: Build failed with an exception.

* What went wrong:
Execution failed for task ':app:compileAppstoreReleaseKotlin'.
> A failure occurred while executing org.jetbrains.kotlin.compilerRunner.GradleCompilerRunnerWithWorkers$GradleKotlinCompilerWorkAction
   > Compilation error. See log for more details

* Try:
> Run with --stacktrace option to get the stack trace.
> Run with --info or --debug option to get more log output.

BUILD FAILED in 2m 3s`.split('\n');

const FAILURE_TWO = `
FAILURE: Build completed with 2 failures.

1: Task failed with an exception.
-----------
* Where:
Build file 'C:\\mxnb\\App\\android\\app\\build.gradle' line: 12

* What went wrong:
A problem occurred evaluating project ':app'.
> Could not find method foo()

* Try:
> Run with --stacktrace option to get the stack trace.
==============================================================================

2: Task failed with an exception.
-----------
* What went wrong:
SDK location not found. Define a valid SDK location with an ANDROID_HOME environment variable.

* Try:
> Run with --info.
==============================================================================

BUILD FAILED in 10s`.split('\n');

test('summarizeGradleFailure: jedna i wiele sekcji „What went wrong”', () => {
  assert.deepEqual(summarizeGradleFailure(FAILURE_ONE), [
    "Execution failed for task ':app:compileAppstoreReleaseKotlin'.\n" +
      '> A failure occurred while executing org.jetbrains.kotlin.compilerRunner.GradleCompilerRunnerWithWorkers$GradleKotlinCompilerWorkAction\n' +
      '   > Compilation error. See log for more details',
  ]);
  const two = summarizeGradleFailure(FAILURE_TWO);
  assert.equal(two.length, 2);
  assert.match(
    two[0],
    /^A problem occurred evaluating project ':app'\.\n> Could not find method foo\(\)$/,
  );
  assert.match(two[1], /^SDK location not found/);
  assert.deepEqual(summarizeGradleFailure(['BUILD SUCCESSFUL']), []);
});

test('locateOutputs: znane nazwy i output-metadata.json', async () => {
  assert.deepEqual(await locateOutputs(tmp), { releaseApk: null });
  assert.deepEqual(await locateOutputs(tmp, { debug: true }), { releaseApk: null, debugApk: null });
  await makeOutputs(['release', 'debug', 'aab']);
  const res = await locateOutputs(tmp, { aab: true, debug: true });
  assert.match(res.releaseApk, /release[\\/]app-appstore-release-unsigned\.apk$/);
  assert.match(res.debugApk, /debug[\\/]app-appstore-debug\.apk$/);
  assert.match(res.releaseAab, /appstoreRelease[\\/]app-appstore-release\.aab$/);
  // metadane AGP wskazują inną nazwę
  const rel = path.join(tmp, 'android', 'app', 'build', 'outputs', 'apk', 'appstore', 'release');
  await writeFile(path.join(rel, 'inna.apk'), 'x');
  await writeFile(
    path.join(rel, 'output-metadata.json'),
    JSON.stringify({ elements: [{ outputFile: 'inna.apk' }] }),
  );
  assert.match((await locateOutputs(tmp)).releaseApk, /inna\.apk$/);
});

test('krok gradle (Windows): gradlew.bat, JAVA_HOME/ANDROID_HOME z preflight, wyniki', async () => {
  const calls = [];
  const step = createGradleStep(
    { javaHome: { gradle: 'C:\\z-konfiguracji' }, debugApk: true },
    {
      platform: 'win32',
      env: {},
      run: async (cmd, args, opts) => {
        calls.push({ cmd, args, opts });
        for (const l of [
          '> Task :app:preBuild',
          '> Task :app:assembleAppstoreDebug',
          'BUILD SUCCESSFUL in 4m',
        ])
          opts.onLine(l);
        await makeOutputs();
        return { code: 0 };
      },
    },
  );
  const { ctx: c, logs } = ctx({
    outputs: { preflight: { javaHomeGradle: 'C:\\jdk17', androidHome: 'C:\\sdk' } },
  });
  const out = await step.run(c);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, path.join(tmp, 'android', 'gradlew.bat'));
  assert.equal(calls[0].opts.cwd, path.join(tmp, 'android'));
  assert.deepEqual(calls[0].opts.env, {
    MXNB_KEYSTORE_PASS: undefined,
    MXNB_KEY_PASS: undefined,
    JAVA_HOME: 'C:\\jdk17',
    ANDROID_HOME: 'C:\\sdk',
    ANDROID_SDK_ROOT: 'C:\\sdk',
  });
  assert.ok(calls[0].opts.timeoutMs >= 60 * 60 * 1000);
  assert.deepEqual(out.tasks, ['assembleAppstoreRelease', 'assembleAppstoreDebug']);
  // bez „architectures” – właściwość nie jest przekazywana (domyślne cztery z wtyczki React Native)
  assert.equal(
    calls[0].args.some((a) => a.startsWith('-PreactNativeArchitectures')),
    false,
  );
  assert.deepEqual(out.architectures, ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64']);
  assert.ok(logs.some(([, m]) => /^Architektury: wszystkie/.test(m)));
  assert.match(out.releaseApk, /app-appstore-release-unsigned\.apk$/);
  assert.match(out.debugApk, /app-appstore-debug\.apk$/);
  assert.equal(out.releaseAab, undefined);
  // wyjście Gradle → build.log (debug), na konsolę tylko wynik
  assert.ok(logs.some(([lvl, m]) => lvl === 'debug' && m === '> Task :app:preBuild'));
  assert.ok(logs.some(([lvl, m]) => lvl === 'info' && m === 'BUILD SUCCESSFUL in 4m'));
});

test('krok gradle: aab z konfiguracji, brak pliku wynikowego → błąd', async () => {
  const step = createGradleStep(
    { aab: true },
    {
      platform: 'linux',
      env: { JAVA_HOME: '/jdk' },
      run: async () => (await makeOutputs(['release', 'debug']), { code: 0 }),
    },
  );
  await assert.rejects(step.run(ctx().ctx), (err) => {
    assert.ok(err instanceof GradleError);
    assert.match(err.message, /nie znaleziono plików wynikowych: releaseAab/);
    return true;
  });
});

test('krok gradle: błąd → streszczenie „What went wrong” i miejsce', async () => {
  const step = createGradleStep(
    {},
    {
      platform: 'win32',
      env: {},
      run: async (cmd, args, opts) => {
        FAILURE_TWO.forEach((l) => opts.onLine(l));
        const e = new Error('Polecenie zakończyło się kodem 1');
        e.tail = FAILURE_TWO.slice(-5);
        throw e;
      },
    },
  );
  await assert.rejects(step.run(ctx().ctx), (err) => {
    assert.ok(err instanceof GradleError);
    assert.match(err.message, /build Gradle nie powiódł się:\n1\) A problem occurred evaluating/);
    assert.match(err.message, /\n2\) SDK location not found/);
    assert.match(
      err.message,
      /Miejsce: Build file 'C:\\mxnb\\App\\android\\app\\build\.gradle' line: 12/,
    );
    assert.equal(err.summary.length, 2);
    return true;
  });
});

test('krok gradle: brak gradlew → czytelny błąd', async () => {
  await rm(path.join(tmp, 'android'), { recursive: true });
  const step = createGradleStep({}, { platform: 'win32', env: {}, run: async () => ({}) });
  await assert.rejects(
    step.run(ctx().ctx),
    /brak .*gradlew\.bat – projekt natywny nie został wygenerowany/,
  );
});

test('compactBlock: długie wyjście ninja skrócone do linii z błędami; failureHint: brak miejsca', () => {
  const cmd = `C:\\ndk\\clang++.exe ${'-Ifoo '.repeat(200)}`;
  const block = [
    "Execution failed for task ':react-native-reanimated:buildCMakeDebug[x86][reanimated]'.",
    '> com.android.ide.common.process.ProcessException: ninja: Entering directory `C:\\x`',
    '  [0/2] Re-checking globbed directories...',
  ];
  for (let i = 0; i < 40; i++) {
    block.push(`  [${i}/113] Building CXX object a${i}.o`, `  FAILED: a${i}.o`, `  ${cmd}`);
    block.push(
      '  fatal error: error in backend: IO failure on output stream: No space left on device',
    );
  }
  block.push("  ninja: error: manifest 'build.ninja' still dirty after 100 tries");
  const out = compactBlock(block);
  assert.ok(out.length <= 26, String(out.length));
  assert.equal(out[0], block[0]);
  assert.equal(
    out.filter((l) => /No space left on device/.test(l)).length,
    1,
    'powtórzenia usunięte',
  );
  assert.ok(out.some((l) => /still dirty/.test(l)));
  assert.ok(out.every((l) => l.length <= 302));
  assert.match(out.at(-1), /pominięto \d+ linii – pełne wyjście w build.log/);
  assert.deepEqual(compactBlock(['krótki', 'błąd']), ['krótki', 'błąd']);
  assert.match(failureHint(block), /Brak miejsca na dysku/);
  assert.equal(failureHint(['BUILD FAILED']), null);
});

test('krok gradle: znany błąd (licencje SDK) → podpowiedź z katalogu ze ścieżką SDK z preflight', async () => {
  const out = [
    '* What went wrong:',
    "Could not determine the dependencies of task ':app:compileAppstoreReleaseJavaWithJavac'.",
    '> Failed to install the following Android SDK packages as some licences have not been accepted.',
    '',
    'BUILD FAILED in 41s',
  ];
  const step = createGradleStep(
    {},
    {
      platform: 'win32',
      env: {},
      run: async (cmd, args, opts) => {
        out.forEach((l) => opts.onLine(l));
        throw new Error('Polecenie zakończyło się kodem 1');
      },
    },
  );
  const c = ctx({ outputs: { preflight: { androidHome: 'C:\\Android\\Sdk' } } });
  await assert.rejects(step.run(c.ctx), (err) => {
    assert.ok(err instanceof GradleError);
    assert.match(
      err.message,
      /Podpowiedź \(niezaakceptowane licencje Android SDK\): Zaakceptuj licencje Android SDK: "C:\\Android\\Sdk\\cmdline-tools\\latest\\bin\\sdkmanager\.bat" --licenses/,
    );
    assert.match(err.message, /\nPełne wyjście Gradle: build\.log\.$/);
    return true;
  });
});

test('architektury (D27): -PreactNativeArchitectures w wywołaniu Gradle, w wyniku kroku i w logu', async () => {
  assert.deepEqual(gradleArgs({ architectures: ['arm64-v8a', 'x86_64'] }), [
    'assembleAppstoreRelease',
    '-PreactNativeArchitectures=arm64-v8a,x86_64',
    '--no-daemon',
    '--no-configure-on-demand',
    '--console=plain',
  ]);
  let args;
  const step = createGradleStep(
    { architectures: ['arm64-v8a'] },
    {
      platform: 'win32',
      env: {},
      run: async (cmd, a) => {
        args = a;
        await makeOutputs(['release']);
        return { code: 0 };
      },
    },
  );
  const { ctx: c, logs } = ctx();
  const out = await step.run(c);
  assert.ok(args.includes('-PreactNativeArchitectures=arm64-v8a'));
  assert.deepEqual(out.architectures, ['arm64-v8a']);
  assert.ok(logs.some(([, m]) => m === 'Architektury: arm64-v8a'));
});
