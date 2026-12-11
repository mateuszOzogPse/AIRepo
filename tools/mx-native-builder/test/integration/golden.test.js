// Test referencyjny (T1.14): npm run test:golden
// Kroki template → mxbuild (skipMxBuild, bundle z MendixProject/deployment) → native-deps → assets → configure
// (prawdziwe npm install + native-mobile-toolkit), potem porównanie z test/golden/AIAppMobile.
// Wymaga sieci: GitHub (szablon) i registry.npmjs.org. MXNB_CACHE_DIR – opcjonalny katalog cache z archiwum szablonu.
// MXNB_GOLDEN_KEEP=1 – nie usuwaj katalogu roboczego (diagnostyka).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { Pipeline } from '../../src/core/pipeline.js';
import { createSteps } from '../../src/cli/run.js';
import { validateConfig } from '../../src/config/config.js';
import { compareTrees, formatReport } from '../support/golden-compare.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const GOLDEN = here('../golden/AIAppMobile');
const MPR = here('../../../../MendixProject/AIAppMobile.mpr');
const GENERATE_STEPS = ['template', 'mxbuild', 'native-deps', 'assets', 'configure', 'sync'];
const cfgOf = (workDir, extra = {}) => ({
  mendix: { projectFile: MPR, skipMxBuild: true },
  workDir,
  app: {
    appName: 'AIAppMobile',
    appIdentifier: 'myapp.aiappmobile',
    appVersion: '1.1.1',
    buildNumber: 1,
    runtimeUrl: 'http://localhost:8080/',
    orientation: { portrait: true, landscape: true },
    ...extra,
  },
  signing: { mode: 'unsigned' },
});

test(
  'AIAppMobile: wygenerowany projekt natywny = golden',
  { timeout: 30 * 60 * 1000 },
  async () => {
    // krótka ścieżka – natywne narzędzia Windows nie lubią długich
    const workDir = await mkdtemp(path.join(os.tmpdir(), 'mxnb-golden-'));
    try {
      // ustawienia AIAppMobile z Native Mobile Builder; brak icon/splash = domyślne zasoby buildera
      const { config, errors } = validateConfig(cfgOf(workDir), { configDir: here('.') });
      assert.deepEqual(errors, []);
      // tylko generowanie projektu (bez preflight, podpisu, Gradle i dist – od M2 są w createSteps)
      const steps = createSteps(config).filter((s) => GENERATE_STEPS.includes(s.id));
      assert.deepEqual(
        steps.map((s) => s.id),
        GENERATE_STEPS,
      );
      const pipeline = new Pipeline({ steps, workDir });
      pipeline.on('step:start', (e) => console.log(`# ${e.title}`));
      pipeline.on('step:log', (e) => e.level !== 'debug' && console.log(`#   ${e.message}`));
      const first = await pipeline.run();
      assert.equal(first.state.outputs.configure.npmInstall, 'done');

      const res = await compareTrees(workDir, GOLDEN);
      console.log(formatReport(res).replace(/^/gm, '# '));
      assert.equal(res.differences.length, 0, formatReport(res));

      assert.equal(first.state.outputs.sync.mode, 'full');

      // T3.2 + T3.8: kolejny pełny build bez zmian – npm install pominięty, 0 zmienionych plików
      console.log('# --- drugi przebieg (bez zmian) ---');
      const marker = path.join(workDir, 'android', 'app', 'build', 'mxnb-marker.txt');
      await mkdir(path.dirname(marker), { recursive: true });
      await writeFile(marker, 'wynik Gradle'); // udaje wyniki Gradle – muszą przetrwać
      const second = await pipeline.run();
      assert.equal(second.state.outputs.configure.npmInstall, 'skipped');
      const s2 = second.state.outputs.sync;
      assert.deepEqual([s2.mode, s2.added, s2.changed, s2.removed], ['incremental', 0, 0, 0]);
      assert.equal(await readFile(marker, 'utf8'), 'wynik Gradle');
      const res2 = await compareTrees(workDir, GOLDEN);
      assert.equal(res2.differences.length, 0, formatReport(res2));

      // T3.8: zmiana numeru builda i capability (Maps) – zmieniają się tylko oczekiwane pliki
      console.log('# --- trzeci przebieg (buildNumber 2, Maps) ---');
      const changed = validateConfig(
        cfgOf(workDir, {
          buildNumber: 2,
          capabilities: { maps: { enabled: true, value: 'TEST' } },
        }),
        { configDir: here('.') },
      );
      assert.deepEqual(changed.errors, []);
      const steps3 = createSteps(changed.config).filter((s) => GENERATE_STEPS.includes(s.id));
      const p3 = new Pipeline({ steps: steps3, workDir });
      p3.on('step:log', (e) => e.level !== 'debug' && console.log(`#   ${e.message}`));
      const third = await p3.run();
      const s3 = third.state.outputs.sync;
      assert.equal(s3.mode, 'incremental');
      assert.equal(s3.removed, 0);
      assert.ok(s3.changed > 0);
      const files = s3.changedFiles;
      for (const f of [
        'config.json',
        'package.json',
        '.native_dependencies',
        'android/app/build.gradle',
      ])
        assert.ok(files.includes(f), `oczekiwana zmiana ${f}: ${files.join(', ')}`);
      assert.ok(files.length < 30, `za dużo zmian: ${files.join(', ')}`);
      assert.equal(await readFile(marker, 'utf8'), 'wynik Gradle');
      // workDir = to, co wygenerowałby pełny build w tym samym katalogu (stage)
      const res3 = await compareTrees(workDir, path.join(workDir, '.mxnb', 'stage'));
      assert.equal(res3.differences.length, 0, formatReport(res3));
    } finally {
      if (process.env.MXNB_GOLDEN_KEEP === '1') console.log(`# katalog roboczy: ${workDir}`);
      else await rm(workDir, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
