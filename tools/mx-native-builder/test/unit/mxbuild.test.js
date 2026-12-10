import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, cp } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  mxbuildArgs,
  parseMxBuildErrors,
  copyBundle,
  runMxBuild,
  createMxBuildStep,
  nativeDeploymentDir,
  MxBuildError,
} from '../../src/core/mxbuild.js';
import { ProcessError } from '../../src/core/process.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const MENDIX = here('../../../../MendixProject/');
const GOLDEN = here('../golden/AIAppMobile/');

let tmp;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb mxbuild '));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

test('argumenty MxBuild (Windows, spacje w ścieżkach)', () => {
  assert.deepEqual(
    mxbuildArgs({
      projectFile: 'C:\\Projekty\\Moja App\\App.mpr',
      javaHome: 'C:\\Program Files\\Java\\jdk-25',
      errorsFile: 'C:\\Projekty\\Moja App\\deployment\\e.json',
      platform: 'win32',
    }),
    [
      '--java-home=C:\\Program Files\\Java\\jdk-25',
      '--java-exe-path=C:\\Program Files\\Java\\jdk-25\\bin\\java.exe',
      '--target=deploy',
      '--native-packager',
      '--loose-version-check',
      '--write-errors=C:\\Projekty\\Moja App\\deployment\\e.json',
      'C:\\Projekty\\Moja App\\App.mpr',
    ],
  );
});

test('parsowanie pliku --write-errors (format z dokumentacji Mendix)', () => {
  const problems = parseMxBuildErrors({
    problems: [
      {
        name: 'CE0108',
        severity: 'Error',
        message: 'Start event cannot be the last object of a flow.',
        locations: [
          {
            elementId: 'x',
            unitId: 'y',
            element: 'Start event',
            document: "Microflow 'MyMicroflow'",
            module: 'MyModule',
          },
        ],
      },
      { name: null, severity: 'Warning', message: 'Ostrzeżenie', locations: [] },
    ],
  });
  assert.deepEqual(problems[0], {
    severity: 'Error',
    code: 'CE0108',
    message: 'Start event cannot be the last object of a flow.',
    location: "MyModule → Microflow 'MyMicroflow' → Start event",
  });
  assert.equal(problems[1].severity, 'Warning');
});

test('kopiowanie bundla AIAppMobile: lista plików i zawartość = golden, bez .map', async () => {
  const work = path.join(tmp, 'work');
  const copied = await copyBundle(nativeDeploymentDir(path.join(MENDIX, 'AIAppMobile.mpr')), work);
  assert.equal(copied.length, 40);
  assert.ok(copied.includes('android/app/src/main/assets/index.android.bundle'));
  assert.ok(copied.includes('android/app/src/main/res/raw/keep.xml'));
  assert.ok(copied.includes('ios/Bundle/index.ios.bundle'));
  assert.equal(
    copied.some((f) => f.endsWith('.map')),
    false,
  );
  for (const f of copied) {
    assert.ok(
      readFileSync(path.join(work, f)).equals(readFileSync(path.join(GOLDEN, f))),
      `różnica: ${f}`,
    );
  }
});

test('brak bundla → czytelny błąd', async () => {
  await assert.rejects(
    copyBundle(path.join(tmp, 'native'), path.join(tmp, 'w')),
    /Brak bundla.*skipMxBuild: false/,
  );
});

async function fakeProject() {
  const proj = path.join(tmp, 'Moja App');
  await mkdir(path.join(proj, 'deployment', 'native', 'stare'), { recursive: true });
  await writeFile(path.join(proj, 'App.mpr'), '');
  return path.join(proj, 'App.mpr');
}

test('runMxBuild: usuwa stary deployment/native, uruchamia z poprawnymi argumentami', async () => {
  const mpr = await fakeProject();
  const calls = [];
  const run = async (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    assert.equal(existsSync(path.join(path.dirname(mpr), 'deployment', 'native', 'stare')), false);
    await cp(
      path.join(MENDIX, 'deployment', 'native', 'bundle'),
      path.join(path.dirname(mpr), 'deployment', 'native', 'bundle'),
      { recursive: true },
    );
    opts.onLine('Deploying...');
    return { code: 0 };
  };
  const logs = [];
  await runMxBuild({
    mxbuild: 'C:\\mx\\mxbuild.exe',
    projectFile: mpr,
    javaHome: '/jdk',
    log: (l) => logs.push(l),
    run,
    platform: 'linux',
  });
  assert.equal(calls[0].cmd, 'C:\\mx\\mxbuild.exe');
  assert.equal(calls[0].args.at(-1), mpr);
  assert.equal(calls[0].opts.env.JAVA_HOME, '/jdk');
  assert.deepEqual(logs, ['Deploying...']);
});

test('runMxBuild: błąd modelu (kod 3) → lista błędów z pliku --write-errors', async () => {
  const mpr = await fakeProject();
  const run = async (cmd, args, opts) => {
    const errorsFile = args
      .find((a) => a.startsWith('--write-errors='))
      .slice('--write-errors='.length);
    await writeFile(
      errorsFile,
      JSON.stringify({
        problems: [
          {
            name: 'CE1613',
            severity: 'Error',
            message: 'Brak encji',
            locations: [
              { module: 'MyFirstModule', document: "Page 'Home_Native'", element: 'List view' },
            ],
          },
          { name: 'CW0001', severity: 'Warning', message: 'Ostrzeżenie', locations: [] },
        ],
      }),
    );
    opts.onLine('ERROR: something');
    throw new ProcessError('Polecenie zakończyło się kodem 3', { code: 3 });
  };
  await assert.rejects(
    runMxBuild({ mxbuild: 'mx', projectFile: mpr, javaHome: '/jdk', run }),
    (err) => {
      assert.ok(err instanceof MxBuildError);
      assert.match(err.message, /kodem 3 \(wdrożenie aplikacji nie powiodło się\)/);
      assert.match(err.message, /Błędy w modelu \(1\)/);
      assert.match(
        err.message,
        /\[CE1613\] Brak encji \(MyFirstModule → Page 'Home_Native' → List view\)/,
      );
      assert.equal(err.message.includes('Ostrzeżenie'), false);
      assert.match(err.message, /Podpowiedź \(błędy w modelu Mendix\): .*View → Errors/);
      return true;
    },
  );
});

test('runMxBuild: błąd bez pliku błędów → linie z błędami z wyjścia', async () => {
  const mpr = await fakeProject();
  const run = async (cmd, args, opts) => {
    ['Starting', 'ERROR: Java not found', 'koniec'].forEach((l) => opts.onLine(l));
    throw new ProcessError('x', { code: 1 });
  };
  await assert.rejects(
    runMxBuild({ mxbuild: 'mx', projectFile: mpr, javaHome: '/jdk', run }),
    /błąd wewnętrzny MxBuild[\s\S]*ERROR: Java not found/,
  );
});

test('runMxBuild: sukces bez bundla → błąd z podpowiedzią', async () => {
  const mpr = await fakeProject();
  await assert.rejects(
    runMxBuild({
      mxbuild: 'mx',
      projectFile: mpr,
      javaHome: '/jdk',
      run: async () => ({ code: 0 }),
    }),
    /nie utworzył .*index\.android\.bundle/,
  );
});

test('krok mxbuild: skipMxBuild na MendixProject/deployment (bez uruchamiania MxBuild)', async () => {
  const workDir = path.join(tmp, 'work');
  const step = createMxBuildStep(
    { workDir, mendix: { projectFile: path.join(MENDIX, 'AIAppMobile.mpr'), skipMxBuild: true } },
    { run: () => assert.fail('MxBuild nie powinien być uruchomiony') },
  );
  const out = await step.run({ outputs: {}, log: () => {}, progress: () => {} });
  assert.deepEqual(out, { copied: 40, skipped: true });
  assert.ok(
    (await readFile(path.join(workDir, 'android/app/src/main/assets/index.android.bundle'))).equals(
      await readFile(path.join(GOLDEN, 'android/app/src/main/assets/index.android.bundle')),
    ),
  );
});

test('krok mxbuild: używa MxBuild i JDK wykrytych w preflight', async () => {
  const mpr = await fakeProject();
  let seen;
  const step = createMxBuildStep(
    {
      workDir: path.join(tmp, 'w'),
      mendix: { projectFile: mpr, skipMxBuild: false },
      javaHome: {},
    },
    {
      run: async (cmd, args) => {
        seen = { cmd, args };
        await cp(
          path.join(MENDIX, 'deployment', 'native', 'bundle'),
          path.join(path.dirname(mpr), 'deployment', 'native', 'bundle'),
          { recursive: true },
        );
        return { code: 0 };
      },
    },
  );
  await step.run({
    outputs: { preflight: { mxbuild: '/mx/mxbuild', javaHomeMxbuild: '/jdk25' } },
    log: () => {},
    progress: () => {},
  });
  assert.equal(seen.cmd, '/mx/mxbuild');
  assert.ok(seen.args.includes('--java-home=/jdk25'));
});

test('runMxBuild: błąd pakowania natywnego („errors” w pliku błędów) → komunikat + wyciąg z logu; pełne wyjście', async () => {
  const mpr = await fakeProject();
  const logFile = path.join(
    path.dirname(mpr),
    'deployment',
    'log',
    'native_packager_bundle_ios_log.txt',
  );
  await mkdir(path.dirname(logFile), { recursive: true });
  await writeFile(
    logFile,
    'Starting Metro Bundler\nwarning: something\nerror: Unable to resolve module ./widgets/foo from index.js\n',
  );
  const run = async (cmd, args, opts) => {
    const errorsFile = args
      .find((a) => a.startsWith('--write-errors='))
      .slice('--write-errors='.length);
    // format z Windows (Mendix 11.17.0)
    await writeFile(
      errorsFile,
      JSON.stringify({
        errors: [
          {
            message: `Packaging iOS failed, check ${logFile} for more info.`,
            details: 'System.Exception: Exception of type ...',
          },
        ],
        problems: [],
      }),
    );
    ["Executing step 'Build project'", 'Bundling native app for iOS', 'BUILD FAILED'].forEach((l) =>
      opts.onLine(l),
    );
    throw new ProcessError('x', { code: 3 });
  };
  const logs = [];
  const progress = [];
  await assert.rejects(
    runMxBuild({
      mxbuild: 'mx',
      projectFile: mpr,
      javaHome: '/jdk',
      run,
      log: (l, level) => logs.push([l, level]),
      progress: (m) => progress.push(m),
    }),
    (err) => {
      assert.match(err.message, /Błąd MxBuild:\n {2}- Packaging iOS failed/);
      assert.match(
        err.message,
        /Z logu .*native_packager_bundle_ios_log\.txt:\n {4}error: Unable to resolve module/,
      );
      assert.equal(err.message.includes('Błędy w modelu'), false);
      return true;
    },
  );
  // pełne wyjście MxBuild na konsoli (poziom domyślny)
  assert.deepEqual(progress, []);
  assert.ok(
    logs.some(([l, level]) => l === "Executing step 'Build project'" && level === undefined),
  );
});

test('parseMxBuildErrors: „errors” bez severity → błąd ogólny', () => {
  assert.deepEqual(
    parseMxBuildErrors({
      errors: [{ message: 'Packaging iOS failed', details: 'x' }],
      problems: [],
    }),
    [{ severity: 'Error', message: 'Packaging iOS failed', general: true }],
  );
});

test('runMxBuild: ścieżka projektu z wielkością liter jak na dysku (Metro na Windows)', async () => {
  const mpr = await fakeProject();
  let seen;
  const run = async (cmd, args, opts) => {
    seen = { args, cwd: opts.cwd };
    await cp(
      path.join(MENDIX, 'deployment', 'native', 'bundle'),
      path.join(path.dirname(mpr), 'deployment', 'native', 'bundle'),
      { recursive: true },
    );
    return { code: 0 };
  };
  // w konfiguracji inna wielkość liter niż na dysku (jak C:\dev zamiast C:\DEV)
  const lower = path.join(tmp, 'moja app', 'App.mpr');
  await runMxBuild({
    mxbuild: 'mx',
    projectFile: lower,
    javaHome: '/jdk',
    run,
    platform: 'linux',
    realpath: (p) => (p === lower ? mpr : p),
  });
  assert.equal(seen.args.at(-1), mpr);
  assert.equal(seen.cwd, path.dirname(mpr));
});

test('runMxBuild: „Failed to get the SHA-1” w pakowaniu natywnym → jedno ponowienie (jak w Studio Pro)', async () => {
  const mpr = await fakeProject();
  const logFile = path.join(
    path.dirname(mpr),
    'deployment',
    'log',
    'native_packager_bundle_ios_log.txt',
  );
  await mkdir(path.dirname(logFile), { recursive: true });
  let calls = 0;
  const run = async (cmd, args) => {
    calls++;
    if (calls === 1) {
      // przed ponowieniem deployment/native nie jest czyszczony
      await mkdir(path.join(path.dirname(mpr), 'deployment', 'native'), { recursive: true });
      await writeFile(path.join(path.dirname(mpr), 'deployment', 'native', 'index.js'), '');
      await writeFile(
        logFile,
        '[Output] Error: Failed to get the SHA-1 for: C:\\dev\\x\\deployment\\native\\index.js.\n',
      );
      const errorsFile = args
        .find((a) => a.startsWith('--write-errors='))
        .slice('--write-errors='.length);
      await writeFile(
        errorsFile,
        JSON.stringify({
          errors: [{ message: `Packaging iOS failed, check ${logFile} for more info.` }],
          problems: [],
        }),
      );
      throw new ProcessError('x', { code: 3 });
    }
    assert.ok(existsSync(path.join(path.dirname(mpr), 'deployment', 'native', 'index.js')));
    await cp(
      path.join(MENDIX, 'deployment', 'native', 'bundle'),
      path.join(path.dirname(mpr), 'deployment', 'native', 'bundle'),
      { recursive: true },
    );
    return { code: 0 };
  };
  const logs = [];
  await runMxBuild({
    mxbuild: 'mx',
    projectFile: mpr,
    javaHome: '/jdk',
    run,
    platform: 'linux',
    log: (l, level) => logs.push([l, level]),
  });
  assert.equal(calls, 2);
  assert.ok(logs.some(([l, level]) => level === 'warn' && /ponawiam raz/.test(l)));
});

test('runMxBuild: „Failed to get the SHA-1” także przy ponowieniu → błąd (bez pętli)', async () => {
  const mpr = await fakeProject();
  const logFile = path.join(
    path.dirname(mpr),
    'deployment',
    'log',
    'native_packager_bundle_ios_log.txt',
  );
  await mkdir(path.dirname(logFile), { recursive: true });
  let calls = 0;
  const run = async (cmd, args) => {
    calls++;
    await writeFile(logFile, 'Error: Failed to get the SHA-1 for: index.js\n');
    const errorsFile = args
      .find((a) => a.startsWith('--write-errors='))
      .slice('--write-errors='.length);
    await writeFile(
      errorsFile,
      JSON.stringify({
        errors: [{ message: `Packaging iOS failed, check ${logFile} for more info.` }],
      }),
    );
    throw new ProcessError('x', { code: 3 });
  };
  await assert.rejects(
    runMxBuild({ mxbuild: 'mx', projectFile: mpr, javaHome: '/jdk', run }),
    /Packaging iOS failed[\s\S]*Failed to get the SHA-1[\s\S]*Podpowiedź \(Metro: „Failed to get the SHA-1”\)/,
  );
  assert.equal(calls, 2);
});

test('runMxBuild: zła wersja JDK w wyjściu → podpowiedź javaHome.mxbuild', async () => {
  const mpr = await fakeProject();
  const run = async (cmd, args, opts) => {
    opts.onLine(
      'Exception in thread "main" java.lang.UnsupportedClassVersionError: x has been compiled by a more recent version of the Java Runtime (class file version 69.0)',
    );
    throw new ProcessError('x', { code: 1 });
  };
  await assert.rejects(
    runMxBuild({ mxbuild: 'mx', projectFile: mpr, javaHome: '/jdk', run }),
    /Podpowiedź \(niewłaściwa wersja JDK\): MxBuild wymaga JDK 25 – ustaw javaHome\.mxbuild/,
  );
});
