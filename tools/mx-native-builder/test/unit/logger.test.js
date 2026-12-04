import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Logger, SecretMasker, MASK } from '../../src/core/logger.js';

const SECRET = 'Tajne$Hasło(1)*';

function memConsole() {
  const out = { stdout: '', stderr: '' };
  return {
    out,
    console: {
      stdout: { write: (s) => (out.stdout += s) },
      stderr: { write: (s) => (out.stderr += s) },
    },
  };
}

async function withTmp(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mxnb logger '));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('SecretMasker maskuje wszystkie wystąpienia, znaki specjalne i warianty escapowane', () => {
  const m = new SecretMasker().add(SECRET).add('').add(null);
  assert.equal(m.mask(`a ${SECRET} b ${SECRET}`), `a ${MASK} b ${MASK}`);
  assert.equal(m.mask(`url?p=${encodeURIComponent(SECRET)}`), `url?p=${MASK}`);
  assert.equal(new SecretMasker().add('a"b').mask('{"p":"a\\"b"}'), `{"p":"${MASK}"}`);
  assert.equal(new SecretMasker().mask('bez sekretów'), 'bez sekretów');
});

test('dłuższy sekret maskowany przed krótszym, który jest jego częścią', () => {
  const m = new SecretMasker().add('abc').add('abcdef');
  assert.equal(m.mask('xabcdefx abc'), `x${MASK}x ${MASK}`);
});

test('logger: plik i konsola dostają tekst z zamaskowanymi sekretami, poziomy', async () => {
  await withTmp(async (dir) => {
    const { out, console } = memConsole();
    const logFile = path.join(dir, 'logs', 'build.log');
    const log = new Logger({ console, logFile, now: () => new Date('2026-12-04T10:00:00Z') });
    log.addSecret(SECRET);
    log.info(`hasło=${SECRET}`, { source: 'krok' });
    log.warn('uwaga');
    log.error(new Error(`zły ${SECRET}`));
    log.debug('szczegół');
    log.info('\x1b[32mzielony\x1b[39m');
    log.close();
    const file = await readFile(logFile, 'utf8');
    assert.equal(file.includes(SECRET), false);
    assert.equal(out.stdout.includes(SECRET) || out.stderr.includes(SECRET), false);
    assert.match(file, /^2026-12-04T10:00:00.000Z INFO {2}\[krok\] hasło=\*\*\*$/m);
    assert.match(file, /DEBUG szczegół/);
    assert.match(file, /INFO {2}zielony$/m);
    assert.equal(out.stdout, 'hasło=***\n\x1b[32mzielony\x1b[39m\n');
    assert.equal(out.stderr, 'Ostrzeżenie: uwaga\nBłąd: zły ***\n');
  });
});

test('lineSink: sekret rozdzielony między porcje danych zostaje zamaskowany', () => {
  const { out, console } = memConsole();
  const log = new Logger({ console });
  log.addSecret(SECRET);
  const lines = [];
  const sink = log.lineSink({ source: 'proc', onLine: (l) => lines.push(l) });
  const text = `start\npass: ${SECRET}\r\nkoniec bez nowej linii`;
  const buf = Buffer.from(text, 'utf8');
  // porcje po 3 bajty – rozcina sekret i wielobajtowe znaki UTF-8
  for (let i = 0; i < buf.length; i += 3) sink.write(buf.subarray(i, i + 3));
  sink.end();
  assert.deepEqual(lines, ['start', `pass: ${MASK}`, 'koniec bez nowej linii']);
  assert.equal(out.stdout.includes(SECRET), false);
});

test('proces potomny wypisujący hasło → w logu i na konsoli tylko ***', async () => {
  await withTmp(async (dir) => {
    const { out, console } = memConsole();
    const logFile = path.join(dir, 'build.log');
    const log = new Logger({ console, logFile });
    log.addSecret(SECRET);
    const child = spawn(
      process.execPath,
      [
        '-e',
        'const p = process.env.MXNB_TEST_PASS; process.stdout.write("Hasło: " + p.slice(0, 4)); setTimeout(() => { process.stdout.write(p.slice(4) + "\\n"); console.error("stderr " + p); }, 20);',
      ],
      { env: { ...process.env, MXNB_TEST_PASS: SECRET } },
    );
    const so = log.lineSink({ source: 'child' });
    const se = log.lineSink({ source: 'child', level: 'warn' });
    child.stdout.on('data', so.write);
    child.stderr.on('data', se.write);
    await new Promise((resolve) => child.on('close', resolve));
    so.end();
    se.end();
    log.close();
    const file = await readFile(logFile, 'utf8');
    assert.equal(file.includes(SECRET), false);
    assert.equal(out.stdout.includes(SECRET) || out.stderr.includes(SECRET), false);
    assert.match(file, /Hasło: \*\*\*/);
    assert.match(file, /stderr \*\*\*/);
    assert.match(out.stdout, /Hasło: \*\*\*/);
  });
});
