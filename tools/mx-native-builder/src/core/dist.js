/**
 * Katalog wynikowy i raport (T2.6, D11): `<outputDir>\<appName>\<appVersion>-b<buildNumber>\` z kopiami plików
 * z `android\app\build\outputs` (oryginały nietknięte), `checksums.sha256`, `build-report.json` i `build.log`
 * (fragment dziennika z bieżącego uruchomienia – dopisuje go `mxnb run` po zakończeniu pipeline'u).
 */
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { copyFile, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Ajv from 'ajv';
import { toolVersion } from './version.js';
import { distDir } from './sign-apk.js';

export { distDir };

export const REPORT_FILE = 'build-report.json';
export const CHECKSUMS_FILE = 'checksums.sha256';
export const LOG_FILE = 'build.log';

/** Wszystkie nazwy plików, które narzędzie może zapisać w katalogu wersji (do usuwania pozostałości). */
export const KNOWN_FILES = [
  'release-unsigned.apk',
  'release-signed.apk',
  'debug.apk',
  'release-unsigned.aab',
  'release-signed.aab',
  CHECKSUMS_FILE,
  REPORT_FILE,
  LOG_FILE,
];

export const REPORT_SCHEMA = JSON.parse(
  readFileSync(new URL('./build-report.schema.json', import.meta.url), 'utf8'),
);
const validate = new Ajv({ allErrors: true, strict: false }).compile(REPORT_SCHEMA);

/** Walidacja raportu względem schematu; zwraca listę błędów (pusta = OK). */
export function validateReport(report) {
  return validate(report)
    ? []
    : validate.errors.map((e) => `${e.instancePath || '/'} ${e.message}`);
}

/** SHA-256 pliku (strumieniowo – pliki APK/AAB mają dziesiątki MB). */
export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('error', reject)
      .on('data', (c) => h.update(c))
      .on('end', () => resolve(h.digest('hex')));
  });
}

/** Treść `checksums.sha256` w formacie `sha256sum` (`<hex>  <plik>`), zgodnym z `sha256sum -c`. */
export function formatChecksums(artifacts) {
  return artifacts.map((a) => `${a.sha256}  ${a.file}\n`).join('');
}

/** Kopia przez plik tymczasowy – przerwanie nie zostawia niepełnego pliku pod docelową nazwą. */
async function copyAtomic(src, dest) {
  const tmp = `${dest}.tmp`;
  await copyFile(src, tmp);
  await rename(tmp, dest);
}

/**
 * Lista plików wynikowych: [źródło, nazwa w dist, typ, wariant, podpisany].
 * Pliki podpisane już leżą w dist (krok `sign`) – źródło = cel.
 */
export function plannedArtifacts(outputs, dir) {
  const g = outputs.gradle ?? {};
  const s = outputs.sign ?? {};
  const list = [];
  if (g.releaseApk) list.push([g.releaseApk, 'release-unsigned.apk', 'apk', 'release', false]);
  if (s.signed && s.apk)
    list.push([path.join(dir, 'release-signed.apk'), 'release-signed.apk', 'apk', 'release', true]);
  if (g.debugApk) list.push([g.debugApk, 'debug.apk', 'apk', 'debug', false]);
  if (g.releaseAab) list.push([g.releaseAab, 'release-unsigned.aab', 'aab', 'release', false]);
  if (s.signed && s.aab)
    list.push([path.join(dir, 'release-signed.aab'), 'release-signed.aab', 'aab', 'release', true]);
  return list;
}

/**
 * Raport powstaje w trakcie ostatniego kroku (dist) – w raporcie jest on już zakończony (czas do teraz).
 */
const finishRunning = (now) => (s) => {
  if (s.status !== 'running') return s;
  const ms = now - new Date(s.startedAt);
  const durationMs = Number.isFinite(ms) ? Math.max(0, ms) : undefined;
  return { ...s, status: 'done', finishedAt: now.toISOString(), durationMs };
};

/** Buduje obiekt raportu. */
export function buildReport({ config, outputs, artifacts, steps, now = new Date() }) {
  const sign = outputs.sign ?? {};
  const decision = outputs.signing ?? {};
  const signing = {
    signed: Boolean(sign.signed),
    reason: decision.reason ?? (sign.signed ? 'podpisano' : 'bez podpisu'),
  };
  if (sign.signed) {
    Object.assign(signing, {
      keystore: decision.keystore,
      alias: decision.alias,
      certSha256: sign.certSha256 ?? null,
      certDn: sign.certDn ?? null,
      schemes: sign.schemes ?? {},
    });
  }
  const build = {
    gradleTasks: outputs.gradle?.tasks ?? [],
    aab: Boolean(outputs.gradle?.releaseAab),
    debug: Boolean(outputs.gradle?.debugApk),
  };
  if (outputs.configure?.npmInstall) build.npmInstall = outputs.configure.npmInstall;
  if (outputs.gradle?.architectures) build.architectures = outputs.gradle.architectures;
  if (outputs.sync?.mode) build.sync = outputs.sync;
  if (sign.buildTools) build.buildTools = sign.buildTools;
  return {
    reportVersion: 1,
    createdAt: now.toISOString(),
    tool: {
      name: 'mx-native-builder',
      version: toolVersion(),
      node: process.versions.node,
      platform: `${process.platform}-${process.arch}`,
    },
    app: {
      appName: config.app.appName,
      appIdentifier: config.app.appIdentifier,
      versionName: config.app.appVersion,
      versionCode: config.app.buildNumber,
      runtimeUrl: config.app.runtimeUrl,
    },
    mendix: {
      version: outputs.preflight?.mendixVersion ?? outputs.template?.mendixVersion ?? null,
      projectFile: config.mendix.projectFile,
      mxbuildSkipped: Boolean(outputs.mxbuild?.skipped ?? config.mendix.skipMxBuild),
    },
    template: { version: outputs.template?.templateVersion ?? null },
    toolkit: { version: outputs.configure?.toolkitVersion ?? null },
    nativeDependencies: outputs['native-deps']?.dependencies ?? {},
    build,
    signing,
    artifacts,
    steps: steps
      .map(finishRunning(now))
      .map(({ id, title, status, startedAt, finishedAt, durationMs }) =>
        Object.fromEntries(
          Object.entries({ id, title, status, startedAt, finishedAt, durationMs }).filter(
            ([, v]) => v !== undefined,
          ),
        ),
      ),
  };
}

/** Krok pipeline'u „dist”. */
export function createDistStep(config, deps = {}) {
  const now = deps.now ?? (() => new Date());
  return {
    id: 'dist',
    title: 'Katalog wynikowy i raport',
    async run(ctx) {
      const outputs = ctx.outputs ?? {};
      const dir = distDir(config);
      await mkdir(dir, { recursive: true });
      const planned = plannedArtifacts(outputs, dir);
      if (!planned.some(([, name]) => name === 'release-unsigned.apk')) {
        throw new Error('brak wyników kroku gradle – uruchom mxnb run --from gradle.');
      }
      // pozostałości po wcześniejszym buildzie tej samej wersji (np. podpisany APK, gdy teraz bez podpisu)
      const keep = new Set(planned.map(([, name]) => name));
      for (const name of KNOWN_FILES) {
        if (!keep.has(name)) await rm(path.join(dir, name), { force: true });
      }

      const artifacts = [];
      for (const [src, name, type, variant, signed] of planned) {
        const dest = path.join(dir, name);
        if (path.resolve(src) !== path.resolve(dest)) await copyAtomic(src, dest);
        const [sha256, st] = await Promise.all([sha256File(dest), stat(dest)]);
        artifacts.push({ file: name, type, variant, signed, sha256, size: st.size });
      }
      await writeFile(path.join(dir, CHECKSUMS_FILE), formatChecksums(artifacts), 'utf8');

      const report = buildReport({
        config,
        outputs,
        artifacts,
        steps: ctx.steps?.() ?? [],
        now: now(),
      });
      const errors = validateReport(report);
      if (errors.length) throw new Error(`raport niezgodny ze schematem: ${errors.join('; ')}`);
      await writeFile(path.join(dir, REPORT_FILE), JSON.stringify(report, null, 2) + '\n', 'utf8');

      ctx.log(`Katalog wynikowy: ${dir}`);
      for (const a of artifacts) {
        ctx.log(
          `  ${a.file.padEnd(22)} ${(a.size / 1024 / 1024).toFixed(1).padStart(6)} MB  ${a.sha256}`,
        );
      }
      return { dir, files: artifacts.map((a) => a.file) };
    },
  };
}
