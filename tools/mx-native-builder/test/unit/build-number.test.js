import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  checkBuildNumber,
  nextBuildNumber,
  writeBuildNumber,
  recordBuild,
  readHistory,
  prepareBuildNumber,
  defaultStateDir,
  BuildNumberError,
  HISTORY_FILE,
} from '../../src/core/build-number.js';

let tmp;
let stateDir;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb build number '));
  stateDir = path.join(tmp, 'state');
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const logs = () => {
  const l = { info: [], warn: [] };
  return { l, log: { info: (m) => l.info.push(m), warn: (m) => l.warn.push(m) } };
};

test('defaultStateDir: LOCALAPPDATA na Windows, XDG/~/.local/state gdzie indziej, MXNB_STATE_DIR', () => {
  assert.equal(
    defaultStateDir({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\jan\\AppData\\Local' } }),
    'C:\\Users\\jan\\AppData\\Local\\mxnb',
  );
  assert.equal(defaultStateDir({ platform: 'linux', env: { XDG_STATE_HOME: '/s' } }), '/s/mxnb');
  assert.equal(defaultStateDir({ platform: 'win32', env: { MXNB_STATE_DIR: 'D:\\x' } }), 'D:\\x');
});

test('pamięć: zapis po buildzie, numer nie maleje, uszkodzony plik = pusta pamięć', async () => {
  assert.deepEqual(await readHistory(stateDir), { version: 1, apps: {} });
  const now = new Date('2026-12-07T10:00:00Z');
  await recordBuild(stateDir, { appIdentifier: 'com.a', buildNumber: 5, appVersion: '1.0.0' }, now);
  await recordBuild(stateDir, { appIdentifier: 'com.b', buildNumber: 1, appVersion: '2.0.0' }, now);
  await recordBuild(stateDir, { appIdentifier: 'com.a', buildNumber: 3, appVersion: '0.9.0' }, now);
  const h = await readHistory(stateDir);
  assert.equal(h.apps['com.a'].buildNumber, 5);
  assert.equal(h.apps['com.a'].appVersion, '1.0.0');
  assert.equal(h.apps['com.a'].lastBuiltNumber, 3);
  assert.equal(h.apps['com.b'].buildNumber, 1);
  await writeFile(path.join(stateDir, HISTORY_FILE), '{zepsuty');
  assert.deepEqual(await readHistory(stateDir), { version: 1, apps: {} });
});

test('checkBuildNumber: większy OK, równy i mniejszy → komunikat', () => {
  const history = {
    apps: { 'com.a': { buildNumber: 5, appVersion: '1.0.0', builtAt: '2026-12-01T00:00:00Z' } },
  };
  assert.equal(checkBuildNumber(history, { appIdentifier: 'com.a', buildNumber: 6 }).ok, true);
  assert.equal(checkBuildNumber(history, { appIdentifier: 'com.nowa', buildNumber: 1 }).ok, true);
  for (const n of [5, 4]) {
    const r = checkBuildNumber(history, { appIdentifier: 'com.a', buildNumber: n });
    assert.equal(r.ok, false);
    assert.match(
      r.message,
      new RegExp(
        `numer builda ${n} nie jest większy od ostatnio zbudowanego \\(5, wersja 1\\.0\\.0, 2026-12-01\\)`,
      ),
    );
    assert.match(r.message, /--bump/);
  }
});

test('nextBuildNumber: większy od bieżącego i od zapamiętanego', () => {
  assert.equal(nextBuildNumber(1, undefined), 2);
  assert.equal(nextBuildNumber(3, { buildNumber: 7 }), 8);
  assert.equal(nextBuildNumber(10, { buildNumber: 7 }), 11);
  assert.throws(() => nextBuildNumber(2100000000), BuildNumberError);
});

test('writeBuildNumber: zmienia tylko liczbę, zachowuje CRLF, BOM i układ', async () => {
  const file = path.join(tmp, 'build-config.json');
  const text =
    '\uFEFF{\r\n  "app": {\r\n    "appName": "A",\r\n    "buildNumber":   7,\r\n    "x": 1\r\n  }\r\n}\r\n';
  await writeFile(file, text);
  await writeBuildNumber(file, 8);
  assert.equal(await readFile(file, 'utf8'), text.replace('7,', '8,'));
});

test('writeBuildNumber: niejednoznaczne pole → zapis całego JSON z zachowaniem CRLF', async () => {
  const file = path.join(tmp, 'c.json');
  await writeFile(file, '{"note": {"buildNumber": 1},\r\n "app": {"buildNumber": 2}}\r\n');
  await writeBuildNumber(file, 3);
  const out = await readFile(file, 'utf8');
  assert.deepEqual(JSON.parse(out), { note: { buildNumber: 1 }, app: { buildNumber: 3 } });
  assert.ok(out.includes('\r\n') && !/[^\r]\n/.test(out));
});

const cfg = (buildNumber) => ({
  app: { appIdentifier: 'com.a', appVersion: '1.0.0', buildNumber },
});

test('prepareBuildNumber: --bump zwiększa i zapisuje konfigurację; bez bump powtórzony numer = ostrzeżenie', async () => {
  const file = path.join(tmp, 'build-config.json');
  await writeFile(
    file,
    JSON.stringify({ app: { appIdentifier: 'com.a', buildNumber: 4 } }, null, 2),
  );
  await recordBuild(stateDir, { appIdentifier: 'com.a', buildNumber: 4, appVersion: '1.0.0' });

  const a = logs();
  const res = await prepareBuildNumber({ config: cfg(4), configFile: file, stateDir, log: a.log });
  assert.deepEqual(res, { buildNumber: 4, bumped: false });
  assert.match(a.l.warn[0], /numer builda 4 nie jest większy od ostatnio zbudowanego \(4/);

  const b = logs();
  const config = cfg(4);
  const res2 = await prepareBuildNumber({
    config,
    configFile: file,
    bump: true,
    stateDir,
    log: b.log,
  });
  assert.deepEqual(res2, { buildNumber: 5, bumped: true });
  assert.equal(config.app.buildNumber, 5);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).app.buildNumber, 5);
  assert.match(b.l.info[0], /Numer builda: 4 → 5/);
  assert.deepEqual(b.l.warn, []);
});

test('prepareBuildNumber: --strict-version → błąd; --bump z --from → błąd', async () => {
  await recordBuild(stateDir, { appIdentifier: 'com.a', buildNumber: 9, appVersion: '1.0.0' });
  await assert.rejects(
    prepareBuildNumber({
      config: cfg(9),
      configFile: 'x',
      strict: true,
      stateDir,
      log: logs().log,
    }),
    (err) => err instanceof BuildNumberError && /--strict-version/.test(err.message),
  );
  await assert.rejects(
    prepareBuildNumber({
      config: cfg(9),
      configFile: 'x',
      bump: true,
      from: 'gradle',
      stateDir,
      log: logs().log,
    }),
    /--bump wymaga pełnego buildu/,
  );
  // numer większy – strict przechodzi
  const res = await prepareBuildNumber({
    config: cfg(10),
    configFile: 'x',
    strict: true,
    stateDir,
    log: logs().log,
  });
  assert.equal(res.buildNumber, 10);
});
