import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { main, COMMANDS } from '../../src/cli/main.js';

const BIN = fileURLToPath(new URL('../../bin/mxnb.js', import.meta.url));
const PKG = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

function capture() {
  const out = { stdout: '', stderr: '' };
  return {
    out,
    io: {
      stdout: { write: (s) => (out.stdout += s) },
      stderr: { write: (s) => (out.stderr += s) },
    },
  };
}

test('--help wypisuje wszystkie polecenia i kończy się kodem 0', async () => {
  const { out, io } = capture();
  assert.equal(await main(['--help'], io), 0);
  for (const name of Object.keys(COMMANDS))
    assert.match(out.stdout, new RegExp(`^  ${name}\\b`, 'm'));
  assert.equal(out.stderr, '');
});

test('--version wypisuje wersję z package.json', async () => {
  const { out, io } = capture();
  assert.equal(await main(['--version'], io), 0);
  assert.equal(out.stdout, `${PKG.version}\n`);
});

test('brak polecenia → pomoc na stderr, kod 2', async () => {
  const { out, io } = capture();
  assert.equal(await main([], io), 2);
  assert.match(out.stderr, /Polecenia:/);
});

test('nieznane polecenie → błąd po polsku, kod 2', async () => {
  const { out, io } = capture();
  assert.equal(await main(['build'], io), 2);
  assert.match(out.stderr, /nieznane polecenie „build”/);
});

test('nieznana opcja i brak wartości opcji → komunikaty po polsku', async () => {
  let c = capture();
  assert.equal(await main(['run', '--bogus'], c.io), 2);
  assert.match(c.out.stderr, /nieznana opcja --bogus/);
  c = capture();
  assert.equal(await main(['run', '--config'], c.io), 2);
  assert.match(c.out.stderr, /opcja --config wymaga wartości/);
});

test('pomoc dla polecenia', async () => {
  const { out, io } = capture();
  assert.equal(await main(['run', '--help'], io), 0);
  assert.match(out.stdout, /^mxnb run/);
});

test('bin/mxnb.js uruchamiany jako proces wypisuje pomoc', () => {
  const stdout = execFileSync(process.execPath, [BIN, '--help'], { encoding: 'utf8' });
  assert.match(stdout, /Użycie: mxnb <polecenie>/);
});
