// Test referencyjny (T1.14): npm run test:golden
// Kroki template → mxbuild (skipMxBuild, bundle z MendixProject/deployment) → native-deps → assets → configure
// (prawdziwe npm install + native-mobile-toolkit), potem porównanie z test/golden/AIAppMobile.
// Wymaga sieci: GitHub (szablon) i registry.npmjs.org. MXNB_CACHE_DIR – opcjonalny katalog cache z archiwum szablonu.
// MXNB_GOLDEN_KEEP=1 – nie usuwaj katalogu roboczego (diagnostyka).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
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
const GENERATE_STEPS = ['template', 'mxbuild', 'native-deps', 'assets', 'configure'];

test(
  'AIAppMobile: wygenerowany projekt natywny = golden',
  { timeout: 30 * 60 * 1000 },
  async () => {
    // krótka ścieżka – natywne narzędzia Windows nie lubią długich
    const workDir = await mkdtemp(path.join(os.tmpdir(), 'mxnb-golden-'));
    try {
      // ustawienia AIAppMobile z Native Mobile Builder; brak icon/splash = domyślne zasoby buildera
      const { config, errors } = validateConfig(
        {
          mendix: { projectFile: MPR, skipMxBuild: true },
          workDir,
          app: {
            appName: 'AIAppMobile',
            appIdentifier: 'myapp.aiappmobile',
            appVersion: '1.1.1',
            buildNumber: 1,
            runtimeUrl: 'http://localhost:8080/',
            orientation: { portrait: true, landscape: true },
          },
          signing: { mode: 'unsigned' },
        },
        { configDir: here('.') },
      );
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

      // T3.2: kolejny pełny build bez zmian – szablon od nowa, npm install pominięty, wynik ten sam
      console.log('# --- drugi przebieg (bez zmian) ---');
      const second = await pipeline.run();
      assert.equal(second.state.outputs.configure.npmInstall, 'skipped');
      const res2 = await compareTrees(workDir, GOLDEN);
      console.log(formatReport(res2).replace(/^/gm, '# '));
      assert.equal(res2.differences.length, 0, formatReport(res2));
    } finally {
      if (process.env.MXNB_GOLDEN_KEEP === '1') console.log(`# katalog roboczy: ${workDir}`);
      else await rm(workDir, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
