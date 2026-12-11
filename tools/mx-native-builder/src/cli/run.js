import path from 'node:path';
import { loadConfig, ConfigError } from '../config/config.js';
import { Logger } from '../core/logger.js';
import { Pipeline, PipelineError } from '../core/pipeline.js';
import { createPreflightStep, PreflightError } from '../core/preflight.js';
import { createTemplateStep } from '../core/template.js';
import { createMxBuildStep } from '../core/mxbuild.js';
import { createNativeDepsStep } from '../core/native-deps.js';
import { createAssetsStep } from '../core/assets.js';
import { createConfigureStep } from '../core/configure.js';
import { createSigningStep, SigningError } from '../core/signing.js';
import { createKeystoreVerifier, KeystoreError } from '../core/keystore.js';
import { ARCHITECTURES, createGradleStep } from '../core/gradle.js';
import { createSignStep } from '../core/sign-step.js';
import { createDistStep, LOG_FILE } from '../core/dist.js';
import { createSyncStep, inStage, stageDir } from '../core/stage.js';
import { statSync } from 'node:fs';
import {
  BuildNumberError,
  defaultStateDir,
  prepareBuildNumber,
  recordBuild,
} from '../core/build-number.js';
import { open, writeFile } from 'node:fs/promises';

/**
 * Lista kroków budowania (kolejność jak w planie: krok 0 = preflight + decyzja o podpisie, przed MxBuild).
 */
export function createSteps(config, deps = {}) {
  // T3.8: projekt natywny generowany w katalogu pośrednim, do workDir trafiają tylko zmiany (krok sync)
  const gen = { ...config, workDir: stageDir(config.workDir) };
  const stage = (step) => inStage(step, config);
  return [
    createPreflightStep(config, deps.preflight),
    createSigningStep(config, {
      verify: createKeystoreVerifier(config, deps.keystore),
      ...deps.signing,
    }),
    stage(createTemplateStep(gen, deps.template)),
    stage(createMxBuildStep(gen, deps.mxbuild)),
    stage(createNativeDepsStep(gen)),
    stage(createAssetsStep(gen)),
    stage(createConfigureStep(gen, deps.configure)),
    createSyncStep(config, deps.sync),
    createGradleStep(config, deps.gradle),
    createSignStep(config, deps.sign),
    createDistStep(config, deps.dist),
  ];
}

/**
 * `--arch arm64-v8a,x86_64` → lista architektur (bez powtórzeń) albo błąd.
 * @returns {{ value?: string[], error?: string }}
 */
export function parseArchitectures(text) {
  const value = [
    ...new Set(
      String(text)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (!value.length) return { error: `podaj co najmniej jedną z: ${ARCHITECTURES.join(', ')}` };
  const bad = value.filter((a) => !ARCHITECTURES.includes(a));
  if (bad.length)
    return {
      error: `nieznana architektura ${bad.join(', ')} – dozwolone: ${ARCHITECTURES.join(', ')}`,
    };
  return { value };
}

/**
 * Polecenie `mxnb run`.
 * @param {{configPath: string, from?: string, dryRun?: boolean, clean?: boolean,
 *   stdout: {write(s: string): void}, stderr: {write(s: string): void},
 *   deps?: object, signal?: AbortSignal}} opts
 * @returns {Promise<number>}
 */
export async function runCommand({
  configPath,
  from,
  dryRun,
  clean,
  signingMode,
  aab,
  debug,
  arch,
  bump,
  strictVersion,
  interactive = false,
  getPrompter,
  stdout,
  stderr,
  deps = {},
  signal,
}) {
  let loaded;
  try {
    loaded = await loadConfig(configPath, deps.config);
  } catch (err) {
    if (err instanceof ConfigError) {
      stderr.write(`Błąd: ${err.message}\n`);
      return 1;
    }
    throw err;
  }
  const { config, warnings } = loaded;
  if (aab) config.aab = true;
  if (debug) config.debugApk = true;
  if (arch !== undefined) {
    const list = parseArchitectures(arch);
    if (list.error) {
      stderr.write(`Błąd: --arch: ${list.error}\n`);
      return 2;
    }
    config.architectures = list.value;
  }
  const logFile = dryRun ? undefined : path.join(config.outputDir, LOG_FILE);
  // dziennik jest dopisywany – zapamiętaj początek bieżącego uruchomienia (kopia do katalogu wersji)
  const logStart = logFile ? (statSync(logFile, { throwIfNoEntry: false })?.size ?? 0) : 0;
  const logger = new Logger({ console: { stdout, stderr }, logFile });
  try {
    // sekrety ze zmiennych środowiskowych – nigdy w logach
    for (const name of ['MXNB_KEYSTORE_PASS', 'MXNB_KEY_PASS', 'GITHUB_TOKEN'])
      logger.addSecret(process.env[name]);
    for (const w of warnings) logger.warn(`${w.path}: ${w.message}`);
    const stateDir = deps.stateDir ?? defaultStateDir();
    if (dryRun && bump) {
      logger.info('Dry-run: --bump nie zmienia build-config.json.');
    } else {
      await prepareBuildNumber({
        config,
        configFile: loaded.file,
        bump,
        strict: strictVersion,
        from,
        stateDir,
        log: logger,
      });
    }
    const stepDeps = {
      ...deps,
      signing: { cliMode: signingMode, interactive, getPrompter, ...deps.signing },
    };
    // dane jednego uruchomienia współdzielone przez kroki – tylko w pamięci (hasła!), nie w state.json
    const session = { addSecret: (s) => logger.addSecret(s) };
    const pipeline = new Pipeline({
      steps: createSteps(config, stepDeps),
      workDir: config.workDir,
    });
    pipeline.on('step:start', (e) =>
      logger.info(
        `\n[${e.index + 1}/${e.total}] ${e.title}${e.dryRun ? ' (dry-run – pominięty)' : ''}`,
      ),
    );
    pipeline.on('step:log', (e) => logger.log(e.level, e.message, { source: e.id }));
    pipeline.on(
      'step:progress',
      (e) => e.message && logger.info(`  … ${e.message}`, { source: e.id }),
    );
    pipeline.on(
      'step:end',
      (e) => !e.dryRun && logger.info(`  ✓ ${e.title} (${(e.durationMs / 1000).toFixed(1)} s)`),
    );
    const res = await pipeline.run({ from, dryRun, clean, signal, options: session });
    if (res.dryRun) {
      logger.info(`\nDry-run: zaplanowane kroki: ${res.planned.join(', ')}`);
      return 0;
    }
    try {
      await recordBuild(stateDir, config.app);
    } catch (err) {
      logger.warn(`nie zapisano numeru builda w pamięci (${stateDir}): ${err.message}`);
    }
    const dist = res.state?.outputs?.dist?.dir;
    logger.info(`\nGotowe.${dist ? ` Wyniki: ${dist}` : ''}`);
    if (dist) await copyLogSection(logFile, logStart, path.join(dist, LOG_FILE));
    return 0;
  } catch (err) {
    if (err instanceof BuildNumberError) {
      logger.error(err.message);
      return 1;
    }
    if (err instanceof PipelineError) {
      if (err.cause instanceof PreflightError) {
        const n = err.cause.results.filter((r) => r.status === 'error').length;
        logger.error(`środowisko nie spełnia wymagań (${n}) – szczegóły i sposób naprawy powyżej.`);
      } else if (err.cause instanceof SigningError) {
        logger.error(`podpis: ${err.cause.message}`);
      } else if (err.cause instanceof KeystoreError) {
        if (err.cause.detail) logger.debug(`keystore: ${err.cause.detail}`);
        logger.error(`keystore: ${err.cause.message} Popraw i uruchom ponownie (albo --unsigned).`);
      } else {
        logger.error(err.cause?.message ?? err.message);
      }
      if (err.stepId && !['preflight', 'signing'].includes(err.stepId)) {
        logger.info(`Po usunięciu przyczyny wznów: mxnb run --from ${err.stepId}`);
      }
      return 1;
    }
    if (err?.code === 'EPERM' || err?.code === 'EACCES') {
      logger.error(
        `brak uprawnień do zapisu: ${err.path ?? err.message}. Ustaw w build-config.json workDir/outputDir w katalogu, do którego masz prawo zapisu (np. C:\\Users\\<login>\\mxnb\\${config.app.appName}).`,
      );
      return 1;
    }
    throw err;
  } finally {
    logger.close();
  }
}

/** Kopiuje fragment dziennika od bajtu `start` (bieżące uruchomienie) do pliku `dest`. */
async function copyLogSection(file, start, dest) {
  const fh = await open(file, 'r');
  try {
    const { size } = await fh.stat();
    const buf = Buffer.alloc(Math.max(0, size - start));
    await fh.read(buf, 0, buf.length, start);
    await writeFile(dest, buf);
  } finally {
    await fh.close();
  }
}
