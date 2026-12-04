import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Logger } from '../../src/core/logger.js';
import { runProcess, ProcessError, formatCommand, mergeEnv } from '../../src/core/process.js';

const NODE = process.execPath;
const IS_WINDOWS = process.platform === 'win32';
let dir; // katalog ze spacjami i polskimi znakami

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'mxnb proces ąę '));
  await writeFile(
    path.join(dir, 'echo args.js'),
    'console.log(JSON.stringify(process.argv.slice(2)));',
  );
  await writeFile(
    path.join(dir, 'many lines.js'),
    'for (let i = 1; i <= 100; i++) console.log("linia " + i); process.exit(7);',
  );
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

function memLogger(extra = {}) {
  const out = { stdout: '', stderr: '' };
  const logger = new Logger({
    console: {
      stdout: { write: (s) => (out.stdout += s) },
      stderr: { write: (s) => (out.stderr += s) },
    },
    ...extra,
  });
  return { out, logger };
}

test('skrypt w ścieżce ze spacjami, argumenty ze spacjami i znakami specjalnymi', async () => {
  const args = ['a b', 'c"d', 'e&f|g', '%PATH%', 'ł ó', '', 'x^y', '(z)'];
  const res = await runProcess(NODE, [path.join(dir, 'echo args.js'), ...args], { capture: true });
  assert.equal(res.code, 0);
  assert.deepEqual(JSON.parse(res.stdout), args);
});

test('katalog roboczy (cwd) ze spacjami', async () => {
  const res = await runProcess(NODE, ['-e', 'console.log(process.cwd())'], {
    cwd: dir,
    capture: true,
  });
  assert.equal(path.resolve(res.stdout.trim()), path.resolve(dir));
});

test('wyjście strumieniowane do loggera linia po linii', async () => {
  const { out, logger } = memLogger();
  await runProcess(NODE, ['-e', 'console.log("jeden"); console.error("dwa")'], {
    logger,
    source: 'test',
  });
  assert.match(out.stdout, /jeden\n/);
  assert.match(out.stdout, /dwa\n/);
});

test('niezerowy kod → błąd z poleceniem i ostatnimi 50 liniami wyjścia', async () => {
  const script = path.join(dir, 'many lines.js');
  await assert.rejects(runProcess(NODE, [script]), (err) => {
    assert.ok(err instanceof ProcessError);
    assert.equal(err.code, 7);
    assert.equal(err.tail.length, 50);
    assert.equal(err.tail[0], 'linia 51');
    assert.equal(err.tail[49], 'linia 100');
    assert.ok(err.message.includes(formatCommand(NODE, [script])));
    assert.match(err.message, /zakończyło się kodem 7/);
    assert.equal(err.message.includes('linia 50\n'), false);
    return true;
  });
});

test('sekret w argumentach i wyjściu nie pojawia się w błędzie ani w logu', async () => {
  const secret = 'S3kret!haslo';
  const logDir = await mkdtemp(path.join(os.tmpdir(), 'mxnb log '));
  try {
    const { out, logger } = memLogger({ logFile: path.join(logDir, 'build.log') });
    logger.addSecret(secret);
    await assert.rejects(
      runProcess(NODE, ['-e', 'console.log("pass=" + process.argv[1]); process.exit(1)', secret], {
        logger,
        level: 'info',
      }),
      (err) => {
        assert.equal(err.message.includes(secret), false);
        assert.match(err.message, /pass=\*\*\*/);
        return true;
      },
    );
    logger.close();
    const file = await readFile(path.join(logDir, 'build.log'), 'utf8');
    assert.equal(file.includes(secret), false);
    assert.equal(out.stdout.includes(secret), false);
  } finally {
    await rm(logDir, { recursive: true, force: true });
  }
});

test('zmienne środowiskowe: nadpisanie i usunięcie', async () => {
  process.env.MXNB_TEST_REMOVE = 'x';
  try {
    const res = await runProcess(
      NODE,
      [
        '-e',
        'console.log(JSON.stringify([process.env.MXNB_A, process.env.MXNB_TEST_REMOVE ?? null]))',
      ],
      { env: { MXNB_A: 'wartość', MXNB_TEST_REMOVE: undefined }, capture: true },
    );
    assert.deepEqual(JSON.parse(res.stdout), ['wartość', null]);
  } finally {
    delete process.env.MXNB_TEST_REMOVE;
  }
});

test('mergeEnv na Windows ignoruje wielkość liter nazw', () => {
  const env = mergeEnv({ Path: 'C:\\a', Other: '1' }, { PATH: 'C:\\b' }, { windows: true });
  assert.deepEqual(env, { Other: '1', PATH: 'C:\\b' });
  const posix = mergeEnv({ Path: 'a' }, { PATH: 'b' }, { windows: false });
  assert.deepEqual(posix, { Path: 'a', PATH: 'b' });
});

test('timeout zabija proces (razem z potomnymi) i zgłasza błąd', async () => {
  const started = Date.now();
  await assert.rejects(
    runProcess(
      NODE,
      [
        '-e',
        'require("child_process").spawn(process.execPath, ["-e", "setTimeout(()=>{}, 60000)"], {stdio: "inherit"}); console.log("start"); setTimeout(()=>{}, 60000)',
      ],
      { timeoutMs: 500 },
    ),
    (err) => {
      assert.equal(err.timedOut, true);
      assert.match(err.message, /Przekroczono limit czasu/);
      return true;
    },
  );
  assert.ok(Date.now() - started < 10000);
});

test('przerwanie sygnałem AbortSignal', async () => {
  const ac = new AbortController();
  const q = runProcess(NODE, ['-e', 'setTimeout(()=>{}, 60000)'], { signal: ac.signal });
  setTimeout(() => ac.abort(), 200);
  await assert.rejects(q, /Przerwano/);
  const ac2 = new AbortController();
  ac2.abort();
  await assert.rejects(runProcess(NODE, ['-v'], { signal: ac2.signal }), /Przerwano przed/);
});

test('brak programu → czytelny komunikat', async () => {
  await assert.rejects(
    runProcess(path.join(dir, 'nie ma takiego programu.exe'), ['x']),
    /Nie znaleziono programu/,
  );
});

test('dozwolone niezerowe kody wyjścia', async () => {
  const res = await runProcess(NODE, ['-e', 'process.exit(3)'], { allowedExitCodes: [0, 3] });
  assert.equal(res.code, 3);
});

test(
  'plik .bat ze spacją w ścieżce i argumentami (tylko Windows)',
  { skip: !IS_WINDOWS },
  async () => {
    const bat = path.join(dir, 'skrypt testowy.bat');
    await writeFile(bat, '@echo off\r\necho ARG1=%~1\r\necho ARG2=%~2\r\nexit /b 3\r\n');
    await assert.rejects(runProcess(bat, ['a b', 'c&d'], { capture: true }), (err) => {
      assert.equal(err.code, 3);
      assert.ok(err.tail.includes('ARG1=a b'));
      assert.ok(err.tail.includes('ARG2=c&d'));
      return true;
    });
  },
);
