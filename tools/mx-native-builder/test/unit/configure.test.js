import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  createConfigureStep,
  pinnedToolkitVersion,
  ConfigureError,
  withHeartbeat,
} from '../../src/core/configure.js';
import { loadConfig } from '../../src/config/config.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const GOLDEN_CONFIG = await readFile(here('../golden/AIAppMobile/config.json'), 'utf8');

let tmp;
let config;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb configure '));
  ({ config } = await loadConfig(here('../fixtures/aiappmobile.build-config.json')));
  config = { ...config, workDir: path.join(tmp, 'work') };
  await mkdir(config.workDir, { recursive: true });
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function fakeInstall(workDir, version) {
  const dir = path.join(workDir, 'node_modules', '@mendix', 'native-mobile-toolkit');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'package.json'), JSON.stringify({ version }));
}

function fakeRun(onInstall) {
  const calls = [];
  const run = async (cmd, args, opts) => {
    calls.push([cmd, ...args].join(' '));
    assert.equal(opts.cwd, config.workDir);
    await onInstall?.(args);
    return { code: 0 };
  };
  return { run, calls };
}

const ctx = (outputs = { template: { templateVersion: 'v21.0.1' } }) => {
  const logs = [];
  return { logs, outputs, log: (m, l = 'info') => logs.push(`${l}:${m}`), progress: () => {} };
};

test('config.json = golden; npm install; toolkit 1.0.127 z lockfile → bez przypinania; npm run configure', async () => {
  const f = fakeRun(
    async (args) => args[0] === 'install' && fakeInstall(config.workDir, '1.0.127'),
  );
  const c = ctx();
  const out = await createConfigureStep(config, { run: f.run }).run(c);
  assert.equal(await readFile(path.join(config.workDir, 'config.json'), 'utf8'), GOLDEN_CONFIG);
  assert.deepEqual(f.calls, ['npm install --no-audit --no-fund', 'npm run configure']);
  assert.deepEqual(out, { toolkitVersion: '1.0.127', npmInstall: 'done' });
});

test('inna wersja toolkitu po npm install → doinstalowanie przypiętej (--no-save)', async () => {
  const f = fakeRun(async (args) => {
    if (args[0] === 'install')
      await fakeInstall(config.workDir, args.includes('--no-save') ? '1.0.127' : '1.0.130');
  });
  const c = ctx();
  const out = await createConfigureStep(config, { run: f.run }).run(c);
  assert.deepEqual(f.calls, [
    'npm install --no-audit --no-fund',
    'npm install --no-save --no-audit --no-fund @mendix/native-mobile-toolkit@1.0.127',
    'npm run configure',
  ]);
  assert.equal(out.toolkitVersion, '1.0.127');
  assert.ok(
    c.logs.some((l) => l.startsWith('warn:') && l.includes('1.0.130 → przypięta wersja 1.0.127')),
  );
});

test('szablon bez przypięcia → wersja z lockfile + ostrzeżenie; brak toolkitu → błąd', async () => {
  const f = fakeRun(
    async (args) => args[0] === 'install' && fakeInstall(config.workDir, '1.0.120'),
  );
  const c = ctx({ template: { templateVersion: 'v20.0.2' } });
  assert.equal(
    (await createConfigureStep(config, { run: f.run }).run(c)).toolkitVersion,
    '1.0.120',
  );
  assert.ok(c.logs.some((l) => l.includes('Brak przypiętej wersji toolkitu')));

  await rm(path.join(config.workDir, 'node_modules'), { recursive: true });
  await assert.rejects(
    createConfigureStep(config, { run: fakeRun().run }).run(
      ctx({ template: { templateVersion: 'v20.0.2' } }),
    ),
    (err) =>
      err instanceof ConfigureError &&
      /brak pakietu @mendix\/native-mobile-toolkit/.test(err.message),
  );
});

test('przypięcie wersji toolkitu wg zakresu szablonu', () => {
  assert.equal(pinnedToolkitVersion('v21.0.1'), '1.0.127');
  assert.equal(pinnedToolkitVersion('v21.9.0'), '1.0.127');
  assert.equal(pinnedToolkitVersion('v22.0.0'), null);
  assert.equal(pinnedToolkitVersion(null), null);
});

test('withHeartbeat: długie polecenie → okresowy postęp „trwa”, po zakończeniu cisza', async () => {
  const messages = [];
  const ctx = { progress: ({ message }) => messages.push(message) };
  const res = await withHeartbeat(
    ctx,
    'npm install',
    () => new Promise((r) => setTimeout(() => r('ok'), 120)),
    30,
  );
  assert.equal(res, 'ok');
  assert.ok(messages.length >= 2, JSON.stringify(messages));
  assert.match(messages[0], /^npm install – trwa \(0 min \d+ s\)$/);
  const n = messages.length;
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(messages.length, n);
});

test('npm install: znany błąd (ERESOLVE) → ConfigureError z podpowiedzią; nieznany błąd → bez zmian', async () => {
  const { ProcessError } = await import('../../src/core/process.js');
  const failing = (lines) => async (cmd, args, opts) => {
    lines.forEach((l) => opts.onLine(l, 'stderr'));
    throw new ProcessError('Polecenie zakończyło się kodem 1: npm install', { code: 1, tail: [] });
  };
  await assert.rejects(
    createConfigureStep(config, {
      run: failing([
        'npm error code ERESOLVE',
        'npm error ERESOLVE unable to resolve dependency tree',
      ]),
    }).run(ctx()),
    (err) => {
      assert.ok(err instanceof ConfigureError);
      assert.match(err.message, /^npm install nie powiódł się: Polecenie zakończyło się kodem 1/);
      assert.match(err.message, /Podpowiedź \(konflikt wersji pakietów npm \(ERESOLVE\)\)/);
      assert.equal(err.cause.code, 1);
      return true;
    },
  );
  await assert.rejects(
    createConfigureStep(config, { run: failing(['npm error something odd']) }).run(ctx()),
    (err) => {
      assert.equal(err.name, 'ProcessError');
      return true;
    },
  );
});

test('npm run configure: znany błąd z ogona procesu (proxy z certyfikatem) → podpowiedź', async () => {
  const { ProcessError } = await import('../../src/core/process.js');
  const run = async (cmd, args) => {
    if (args[0] === 'install') return fakeInstall(config.workDir, '1.0.127');
    throw new ProcessError('Polecenie zakończyło się kodem 1: npm run configure', {
      code: 1,
      tail: ['Error: unable to get local issuer certificate'],
    });
  };
  await assert.rejects(createConfigureStep(config, { run }).run(ctx()), (err) => {
    assert.ok(err instanceof ConfigureError);
    assert.match(err.message, /^npm run configure nie powiódł się/);
    assert.match(err.message, /npm config set cafile/);
    return true;
  });
});

// T3.2: drugi build bez zmian pomija npm install
async function templateFiles(lock = '{"lockfileVersion":3}\n') {
  await writeFile(
    path.join(config.workDir, 'package.json'),
    '{"name":"native-template","version":"21.0.1"}\n',
  );
  await writeFile(path.join(config.workDir, 'package-lock.json'), lock);
  await writeFile(path.join(config.workDir, '.npmrc'), 'legacy-peer-deps=true\n');
  await mkdir(path.join(config.workDir, 'patches'), { recursive: true });
  await writeFile(path.join(config.workDir, 'patches', 'a.patch'), 'diff\n');
}
// fałszywy npm install: instaluje toolkit i (jak prawdziwy) przepisuje package-lock.json
const installing = () =>
  fakeRun(async (args) => {
    if (args[0] !== 'install') return;
    await fakeInstall(config.workDir, '1.0.127');
    await writeFile(
      path.join(config.workDir, 'package-lock.json'),
      '{"lockfileVersion":3,"po":1}\n',
    );
  });

test('T3.2: drugi build bez zmian → npm install pominięty (preinstall + lockfile po instalacji); raport', async () => {
  await templateFiles();
  const first = installing();
  assert.equal(
    (await createConfigureStep(config, { run: first.run }).run(ctx())).npmInstall,
    'done',
  );
  assert.deepEqual(first.calls, ['npm install --no-audit --no-fund', 'npm run configure']);

  // kolejny pełny build: szablon rozpakowany od nowa (lockfile jak w szablonie), node_modules zostaje
  await templateFiles();
  const second = installing();
  const c = ctx();
  const out = await createConfigureStep(config, { run: second.run }).run(c);
  assert.equal(out.npmInstall, 'skipped');
  assert.deepEqual(second.calls, ['npm run preinstall --if-present', 'npm run configure']);
  assert.ok(c.logs.some((l) => /npm install pominięty/.test(l)));
  assert.equal(
    await readFile(path.join(config.workDir, 'package-lock.json'), 'utf8'),
    '{"lockfileVersion":3,"po":1}\n',
  );

  // --from configure: lockfile już przepisany przez npm – też pominięty
  const third = installing();
  assert.equal(
    (await createConfigureStep(config, { run: third.run }).run(ctx())).npmInstall,
    'skipped',
  );
});

test('T3.2: zmiana package.json / łatki / Node albo brak node_modules → pełny npm install', async () => {
  await templateFiles();
  await createConfigureStep(config, { run: installing().run }).run(ctx());
  const again = async (deps = {}) => {
    const f = installing();
    const out = await createConfigureStep(config, { run: f.run, ...deps }).run(ctx());
    return out.npmInstall;
  };

  await templateFiles();
  await writeFile(
    path.join(config.workDir, 'package.json'),
    '{"name":"native-template","dependencies":{"x":"1.0.0"}}\n',
  );
  assert.equal(await again(), 'done');

  await writeFile(path.join(config.workDir, 'patches', 'b.patch'), 'nowa łatka\n');
  assert.equal(await again(), 'done');
  assert.equal(await again(), 'skipped');

  assert.equal(await again({ hashEnv: { node: '0.0.1' } }), 'done');

  await rm(path.join(config.workDir, 'node_modules'), { recursive: true });
  assert.equal(await again(), 'done');
});

test('T3.2: nieudany npm install nie zostawia znacznika – następny build instaluje ponownie', async () => {
  await templateFiles();
  await createConfigureStep(config, { run: installing().run }).run(ctx());
  await templateFiles();
  await writeFile(path.join(config.workDir, '.npmrc'), 'legacy-peer-deps=false\n');
  const boom = async (cmd, args) => {
    if (args[0] === 'install') throw new Error('przerwano');
    return { code: 0 };
  };
  await assert.rejects(createConfigureStep(config, { run: boom }).run(ctx()), /przerwano/);
  // powrót do wejść sprzed nieudanej próby: node_modules mógł zostać częściowo zmieniony → instalacja
  await templateFiles();
  const f = installing();
  assert.equal((await createConfigureStep(config, { run: f.run }).run(ctx())).npmInstall, 'done');
});
