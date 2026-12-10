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
  assert.deepEqual(out, { toolkitVersion: '1.0.127' });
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
