import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createSyncStep,
  inStage,
  moveNodeModulesToStage,
  restoreNodeModules,
  listFiles,
  stageDir,
  syncProject,
} from '../../src/core/stage.js';

const FP = { template: 'v21.0.1', mxnb: '1.0.0' };

async function tmpWork() {
  return mkdtemp(path.join(os.tmpdir(), 'mxnb-stage-'));
}
async function put(root, rel, text) {
  const f = path.join(root, rel);
  await mkdir(path.dirname(f), { recursive: true });
  await writeFile(f, text);
}
const read = (root, rel) => readFile(path.join(root, rel), 'utf8');
const exists = async (f) => !!(await lstat(f).catch(() => null));
const OLD = new Date('2020-01-01T00:00:00Z');

test('node_modules: przeniesienie do stage na czas configure i powrót do workDir', async () => {
  const work = await tmpWork();
  try {
    await put(work, 'node_modules/pkg/index.js', 'x');
    await mkdir(stageDir(work), { recursive: true });
    await moveNodeModulesToStage(work);
    assert.equal(await exists(path.join(work, 'node_modules')), false);
    assert.equal(await read(stageDir(work), 'node_modules/pkg/index.js'), 'x');
    await restoreNodeModules(work);
    assert.equal(await read(work, 'node_modules/pkg/index.js'), 'x');
    assert.equal(await exists(path.join(stageDir(work), 'node_modules')), false);
    await restoreNodeModules(work); // nic do przywrócenia
    assert.equal(await read(work, 'node_modules/pkg/index.js'), 'x');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('node_modules: nieaktualna kopia w stage (przerwane uruchomienie) nie zastępuje pakietów z workDir', async () => {
  const work = await tmpWork();
  try {
    await put(stageDir(work), 'node_modules/stary/a.js', 'a');
    await put(work, 'node_modules/nowy/b.js', 'b');
    await moveNodeModulesToStage(work);
    assert.equal(await read(stageDir(work), 'node_modules/nowy/b.js'), 'b');
    assert.equal(await exists(path.join(stageDir(work), 'node_modules/stary')), false);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('syncProject: pierwsza synchronizacja = pełne odtworzenie (bez node_modules i .mxnb)', async () => {
  const work = await tmpWork();
  try {
    const stage = stageDir(work);
    await put(stage, 'package.json', '{}');
    await put(stage, 'android/app/build.gradle', 'g');
    await put(work, 'node_modules/pkg/x.js', 'pkg');
    await put(work, 'stary-plik.txt', 'stary'); // pozostałość sprzed T3.8
    const res = await syncProject(work, { fingerprint: FP });
    assert.equal(res.mode, 'full');
    assert.equal(res.reason, 'pierwsza synchronizacja');
    assert.deepEqual(res.added, ['android/app/build.gradle', 'package.json']);
    assert.equal(await read(work, 'android/app/build.gradle'), 'g');
    assert.equal(await exists(path.join(work, 'stary-plik.txt')), false);
    assert.equal(await read(work, 'node_modules/pkg/x.js'), 'pkg');
    assert.deepEqual(await listFiles(work, { skipTop: ['.mxnb', 'node_modules'] }), [
      'android/app/build.gradle',
      'package.json',
    ]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('syncProject: przyrostowo – tylko zmienione pliki, daty niezmienionych i wyniki Gradle zachowane', async () => {
  const work = await tmpWork();
  try {
    const stage = stageDir(work);
    await put(stage, 'package.json', '{}');
    await put(stage, 'config.json', '{"buildNumber":1}');
    await put(stage, 'android/app/src/main/res/a.png', 'png');
    await put(stage, 'android/app/src/main/res/stary.png', 'old');
    await syncProject(work, { fingerprint: FP });
    // wyniki Gradle (spoza synchronizacji) i stare daty modyfikacji
    await put(work, 'android/app/build/outputs/app.apk', 'apk');
    await put(work, 'android/app/.cxx/cache.txt', 'cxx');
    await utimes(path.join(work, 'package.json'), OLD, OLD);

    // nowy build: zmiana numeru, nowy plik, usunięty plik
    await put(stage, 'config.json', '{"buildNumber":2}');
    await put(stage, 'android/app/src/main/res/nowy.png', 'new');
    await rm(path.join(stage, 'android/app/src/main/res/stary.png'));
    const res = await syncProject(work, { fingerprint: FP });
    assert.equal(res.mode, 'incremental');
    assert.deepEqual(res.changed, ['config.json']);
    assert.deepEqual(res.added, ['android/app/src/main/res/nowy.png']);
    assert.deepEqual(res.removed, ['android/app/src/main/res/stary.png']);
    assert.equal(res.unchanged, 2);
    assert.equal(await read(work, 'config.json'), '{"buildNumber":2}');
    assert.equal(await exists(path.join(work, 'android/app/src/main/res/stary.png')), false);
    assert.equal(await read(work, 'android/app/build/outputs/app.apk'), 'apk');
    assert.equal(await read(work, 'android/app/.cxx/cache.txt'), 'cxx');
    assert.equal((await stat(path.join(work, 'package.json'))).mtime.getTime(), OLD.getTime());

    // bez zmian → nic nie skopiowane
    const again = await syncProject(work, { fingerprint: FP });
    assert.deepEqual([again.added, again.changed, again.removed], [[], [], []]);
    assert.equal(again.unchanged, 4);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('syncProject: usunięcie ostatniego pliku katalogu usuwa pusty katalog', async () => {
  const work = await tmpWork();
  try {
    const stage = stageDir(work);
    await put(stage, 'package.json', '{}');
    await put(stage, 'assets/fonts/a.ttf', 'f');
    await syncProject(work, { fingerprint: FP });
    await rm(path.join(stage, 'assets'), { recursive: true });
    const res = await syncProject(work, { fingerprint: FP });
    assert.deepEqual(res.removed, ['assets/fonts/a.ttf']);
    assert.equal(await exists(path.join(work, 'assets')), false);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('syncProject: inny odcisk generatora (nowy szablon) → pełne odtworzenie, wyniki Gradle usunięte', async () => {
  const work = await tmpWork();
  try {
    const stage = stageDir(work);
    await put(stage, 'package.json', '{}');
    await syncProject(work, { fingerprint: FP });
    await put(work, 'android/app/build/outputs/app.apk', 'apk');
    await put(work, 'node_modules/pkg/x.js', 'pkg');
    const res = await syncProject(work, { fingerprint: { ...FP, template: 'v21.1.0' } });
    assert.equal(res.mode, 'full');
    assert.equal(res.reason, 'zmiana wersji szablonu lub mxnb');
    assert.equal(await exists(path.join(work, 'android/app/build')), false);
    assert.equal(await read(work, 'node_modules/pkg/x.js'), 'pkg');
    assert.equal(await read(work, 'package.json'), '{}');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('syncProject: pusty katalog pośredni → czytelny błąd', async () => {
  const work = await tmpWork();
  try {
    await assert.rejects(syncProject(work, { fingerprint: FP }), /katalog pośredni .* jest pusty/);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('krok sync: log z listą zmian i wynik do raportu', async () => {
  const work = await tmpWork();
  try {
    const stage = stageDir(work);
    await put(stage, 'package.json', '{}');
    await put(stage, 'config.json', '1');
    const step = createSyncStep({ workDir: work }, { version: '1.0.0' });
    const outputs = { template: { templateVersion: 'v21.0.1' } };
    const logs = [];
    const ctx = { outputs, log: (m, l = 'info') => logs.push([l, m]) };
    const first = await step.run(ctx);
    assert.equal(first.mode, 'full');
    assert.deepEqual(first.changedFiles, []);
    assert.match(logs[0][1], /Pełne odtworzenie projektu \(pierwsza synchronizacja\): 2 plików/);

    logs.length = 0;
    await put(stage, 'config.json', '2');
    const second = await step.run(ctx);
    assert.deepEqual(
      { mode: second.mode, changed: second.changed, added: second.added, removed: second.removed },
      { mode: 'incremental', changed: 1, added: 0, removed: 0 },
    );
    assert.deepEqual(second.changedFiles, ['config.json']);
    assert.match(
      logs[0][1],
      /Zmienione pliki: 1, nowe: 0, usunięte: 0 \(bez zmian: 1\)\. Wyniki Gradle zachowane\./,
    );
    assert.deepEqual(logs[1], ['info', '  ~ config.json']);

    logs.length = 0;
    await step.run(ctx);
    assert.match(logs[0][1], /Projekt bez zmian \(2 plików\)/);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('inStage: kroki generowania w katalogu pośrednim; configure ma node_modules także po błędzie', async () => {
  const work = await tmpWork();
  try {
    const seen = [];
    const fake = (id, fail) => ({
      id,
      title: id,
      run: async (ctx) => {
        seen.push([id, ctx.workDir]);
        if (id === 'configure') seen.push(['nm', await read(ctx.workDir, 'node_modules/pkg/x.js')]);
        if (fail) throw new Error('npm padł');
      },
    });
    const cfg = { workDir: work };
    await assert.rejects(
      inStage(fake('mxbuild'), cfg).run({ workDir: work }),
      /brak katalogu pośredniego .* uruchom mxnb run bez --from/,
    );
    await inStage(fake('template'), cfg).run({ workDir: work });
    await put(stageDir(work), 'package.json', '{}');
    await put(work, 'node_modules/pkg/x.js', 'pkg');
    await inStage(fake('mxbuild'), cfg).run({ workDir: work });
    await assert.rejects(inStage(fake('configure', true), cfg).run({ workDir: work }), /npm padł/);
    assert.equal(await read(work, 'node_modules/pkg/x.js'), 'pkg');
    assert.deepEqual(seen, [
      ['template', stageDir(work)],
      ['mxbuild', stageDir(work)],
      ['configure', stageDir(work)],
      ['nm', 'pkg'],
    ]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('syncProject: project.pbxproj różniący się tylko losowymi identyfikatorami = bez zmian', async () => {
  const work = await tmpWork();
  try {
    const stage = stageDir(work);
    const pbx = 'ios/App.xcodeproj/project.pbxproj';
    await put(
      stage,
      pbx,
      'A1B2C3D4E5F6A1B2C3D4E5F6 /* App */ = { target = 0123456789ABCDEF01234567; };',
    );
    await syncProject(work, { fingerprint: FP });
    await put(
      stage,
      pbx,
      'FFFFFFFFFFFFFFFFFFFFFFFF /* App */ = { target = 000000000000000000000000; };',
    );
    const same = await syncProject(work, { fingerprint: FP });
    assert.deepEqual([same.changed, same.unchanged], [[], 1]);
    await put(
      stage,
      pbx,
      'FFFFFFFFFFFFFFFFFFFFFFFF /* Inna */ = { target = 000000000000000000000000; };',
    );
    const diff = await syncProject(work, { fingerprint: FP });
    assert.deepEqual(diff.changed, [pbx]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
