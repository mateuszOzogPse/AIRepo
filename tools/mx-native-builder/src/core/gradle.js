/**
 * Build Gradle (T2.1, D8): `android\gradlew.bat assembleAppstoreRelease --no-daemon` (+ `assembleAppstoreDebug` przy
 * `debugApk`, `bundleAppstoreRelease` przy `aab`). Wyniki zostają w `android/app/build/outputs` (D11) – krok tylko je
 * odnajduje i zwraca ścieżki.
 */
import { chmod, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { knownErrorHint } from './known-errors.js';
import { runProcess } from './process.js';
import { ENV_KEY_PASS, ENV_KEYSTORE_PASS } from './signing.js';

export const GRADLE_TIMEOUT_MS = 90 * 60 * 1000;
/** Architektury Androida obsługiwane przez React Native (kolejność jak w szablonie). */
export const ARCHITECTURES = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'];
/**
 * Właściwość Gradle czytana przez wtyczkę React Native (`ndk.abiFilters` aplikacji) i biblioteki z kodem C++
 * (reanimated, worklets, op-sqlite, screens…) – D27.
 */
export const ARCH_PROPERTY = 'reactNativeArchitectures';
const PROGRESS_INTERVAL_MS = 15_000;

/** Błąd buildu Gradle ze streszczeniem („What went wrong”). */
export class GradleError extends Error {
  constructor(message, { summary = [], tail = [] } = {}) {
    super(message);
    this.name = 'GradleError';
    this.summary = summary;
    this.tail = tail;
  }
}

/** Zadania Gradle wg D8. */
export function gradleTasks({ aab = false, debug = false } = {}) {
  return [
    'assembleAppstoreRelease',
    ...(debug ? ['assembleAppstoreDebug'] : []),
    ...(aab ? ['bundleAppstoreRelease'] : []),
  ];
}

/**
 * Argumenty `gradlew`. `--console=plain` – wyjście bez sekwencji sterujących, łatwe do analizy.
 * `--no-configure-on-demand` – szablon ma `org.gradle.configureondemand=true`, a wtyczka React Native
 * (`ReactRootProjectPlugin`) w `projectsEvaluated` uzależnia `:app:preBuild` od `preBuild` wszystkich bibliotek
 * (codegen przed CMake). Przy konfiguracji na żądanie biblioteki nie są jeszcze skonfigurowane, zależność nie
 * powstaje i `:app:buildCMake*` startuje bez nagłówków codegen (Windows: brak `rnpicker/Props.h`, `RNFastImageSpec.h`).
 */
export function gradleArgs(opts = {}) {
  const arch = opts.architectures?.length
    ? [`-P${ARCH_PROPERTY}=${opts.architectures.join(',')}`]
    : [];
  return [
    ...gradleTasks(opts),
    ...arch,
    '--no-daemon',
    '--no-configure-on-demand',
    '--console=plain',
  ];
}

/**
 * Streszczenie błędu z wyjścia Gradle: treść sekcji „* What went wrong:” (każda, gdy błędów jest kilka),
 * bez „* Try:” i stack trace.
 * @param {string[]} lines
 * @returns {string[]} lista błędów (każdy może być wielolinijkowy)
 */
export function summarizeGradleFailure(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\* What went wrong:/.test(lines[i].trim())) continue;
    const block = [];
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (/^\* (Try|Exception is|Get more help|Where):/.test(l.trim()) || /^BUILD FAILED/.test(l))
        break;
      if (/^\d+: Task failed with an exception\.$/.test(l.trim())) break;
      if (/^={5,}/.test(l.trim())) break;
      block.push(l.replace(/\s+$/, ''));
    }
    while (block.length && block[block.length - 1] === '') block.pop();
    if (block.length) out.push(compactBlock(block).join('\n'));
  }
  return out;
}

const MAX_BLOCK_LINES = 25;
const MAX_LINE_CHARS = 300;
const KEY_LINE =
  /(fatal error|error:|FAILED:|No space left on device|not enough space|not found|ninja: error|What went wrong)/i;

/**
 * Skraca długą sekcję błędu (np. wyjście ninja z pełnymi wierszami poleceń clang++ – setki KB): pierwsze linie,
 * potem tylko unikalne linie z błędami, każda przycięta. Całość zostaje w build.log.
 */
export function compactBlock(block) {
  const cut = (l) => (l.length > MAX_LINE_CHARS ? `${l.slice(0, MAX_LINE_CHARS)} …` : l);
  if (block.length <= MAX_BLOCK_LINES && block.every((l) => l.length <= MAX_LINE_CHARS))
    return block;
  const head = block.slice(0, 3).map(cut);
  const seen = new Set();
  const keys = [];
  for (const l of block.slice(3)) {
    const t = l.trim();
    if (!KEY_LINE.test(t) || /^(FAILED: |C:\\|\/)/.test(t) || t.length > 600) continue;
    const norm = t.replace(/\s+/g, ' ');
    if (seen.has(norm)) continue;
    seen.add(norm);
    keys.push(cut(l));
  }
  const shown = keys.slice(0, MAX_BLOCK_LINES - head.length);
  const omitted = block.length - head.length - shown.length;
  return [
    ...head,
    ...shown,
    ...(omitted > 0 ? [`  … (pominięto ${omitted} linii – pełne wyjście w build.log)`] : []),
  ];
}

/** Podpowiedzi do znanych przyczyn błędu Gradle (katalog T3.1) – tekst albo null. */
export function failureHint(lines, ctx = {}) {
  return knownErrorHint(lines, { ...ctx, step: 'gradle' });
}

/** Linie „Where” (plik:linia) – pomocne przy błędach skryptów. */
function whereLines(lines) {
  const res = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\* Where:/.test(lines[i].trim()) && lines[i + 1]) res.push(lines[i + 1].trim());
  }
  return res;
}

const exists = async (p) => {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
};

/**
 * Odnajduje plik wynikowy w katalogu wariantu: najpierw `output-metadata.json` (AGP), potem znane nazwy.
 * @returns {Promise<string|null>}
 */
async function findOutput(dir, candidates) {
  try {
    const meta = JSON.parse(await readFile(path.join(dir, 'output-metadata.json'), 'utf8'));
    const file = meta?.elements?.[0]?.outputFile;
    if (file && (await exists(path.join(dir, file)))) return path.join(dir, file);
  } catch {
    // brak metadanych – szukaj po nazwie
  }
  for (const name of candidates) {
    if (await exists(path.join(dir, name))) return path.join(dir, name);
  }
  return null;
}

/**
 * Ścieżki plików wynikowych w projekcie natywnym (D8).
 * @param {string} workDir
 * @param {{aab?: boolean, debug?: boolean}} opts
 */
export async function locateOutputs(workDir, { aab = false, debug = false } = {}) {
  const outputs = path.join(workDir, 'android', 'app', 'build', 'outputs');
  const res = {
    releaseApk: await findOutput(path.join(outputs, 'apk', 'appstore', 'release'), [
      'app-appstore-release-unsigned.apk',
      'app-appstore-release.apk',
    ]),
  };
  if (debug) {
    res.debugApk = await findOutput(path.join(outputs, 'apk', 'appstore', 'debug'), [
      'app-appstore-debug.apk',
    ]);
  }
  if (aab) {
    res.releaseAab = await findOutput(path.join(outputs, 'bundle', 'appstoreRelease'), [
      'app-appstore-release.aab',
    ]);
  }
  return res;
}

/**
 * Krok pipeline'u „gradle”.
 * @param {object} config
 * @param {{run?: typeof runProcess, platform?: string, env?: object, aab?: boolean, timeoutMs?: number,
 *   now?: () => number}} [deps]
 */
export function createGradleStep(config, deps = {}) {
  const run = deps.run ?? runProcess;
  const platform = deps.platform ?? process.platform;
  const now = deps.now ?? Date.now;
  return {
    id: 'gradle',
    title: 'Build Gradle (APK)',
    async run(ctx) {
      const aab = deps.aab ?? Boolean(config.aab);
      const debug = deps.debug ?? Boolean(config.debugApk);
      const architectures = config.architectures?.length ? [...config.architectures] : null;
      const env = deps.env ?? process.env;
      const androidDir = path.join(ctx.workDir, 'android');
      const isWin = platform === 'win32';
      const gradlew = path.join(androidDir, isWin ? 'gradlew.bat' : 'gradlew');
      if (!(await exists(gradlew))) {
        throw new GradleError(
          `brak ${gradlew} – projekt natywny nie został wygenerowany. Uruchom mxnb run bez --from.`,
        );
      }
      if (!isWin) await chmod(gradlew, 0o755).catch(() => {});

      const pre = ctx.outputs?.preflight ?? {};
      const javaHome = pre.javaHomeGradle ?? config.javaHome?.gradle ?? env.JAVA_HOME;
      const androidHome =
        pre.androidHome ?? config.androidHome ?? env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT;
      // Gradle nie potrzebuje haseł podpisu – nie przekazujemy ich do procesów buildu
      const childEnv = { [ENV_KEYSTORE_PASS]: undefined, [ENV_KEY_PASS]: undefined };
      if (javaHome) childEnv.JAVA_HOME = javaHome;
      if (androidHome) {
        childEnv.ANDROID_HOME = androidHome;
        childEnv.ANDROID_SDK_ROOT = androidHome;
      }
      const args = gradleArgs({ aab, debug, architectures });
      ctx.log(
        `Architektury: ${architectures ? architectures.join(', ') : `wszystkie (${ARCHITECTURES.join(', ')})`}`,
      );
      ctx.log(
        `JAVA_HOME=${javaHome ?? '(z systemu)'}, ANDROID_HOME=${androidHome ?? '(z systemu)'}`,
      );
      ctx.log(`Uruchamiam: ${path.relative(ctx.workDir, gradlew)} ${args.join(' ')}`);
      ctx.progress({
        message: 'Gradle: start (pierwszy build pobiera zależności – kilkanaście minut)',
      });

      let lastProgress = now();
      const all = [];
      const onLine = (line) => {
        all.push(line);
        if (all.length > 5000) all.splice(0, all.length - 5000);
        ctx.log(line, 'debug');
        const m = /^> Task (\S+)/.exec(line);
        if (m) {
          if (now() - lastProgress >= PROGRESS_INTERVAL_MS) {
            lastProgress = now();
            ctx.progress({ message: `Gradle: ${m[1]}` });
          }
        } else if (/^BUILD (SUCCESSFUL|FAILED)/.test(line)) {
          ctx.log(line);
        }
      };

      const started = now();
      try {
        await run(gradlew, args, {
          cwd: androidDir,
          env: childEnv,
          timeoutMs: deps.timeoutMs ?? GRADLE_TIMEOUT_MS,
          signal: ctx.signal,
          onLine,
          tailLines: 50,
        });
      } catch (err) {
        if (ctx.signal?.aborted) throw err;
        const summary = summarizeGradleFailure(all);
        const where = whereLines(all);
        const hint = failureHint(all, { androidHome });
        const text = summary.length
          ? summary.map((s, i) => (summary.length > 1 ? `${i + 1}) ${s}` : s)).join('\n')
          : (err.message ?? String(err));
        throw new GradleError(
          `build Gradle nie powiódł się:\n${text}${where.length ? `\nMiejsce: ${where.join('; ')}` : ''}` +
            `${hint ? `\n${hint}` : ''}\nPełne wyjście Gradle: build.log.`,
          { summary, tail: err.tail ?? all.slice(-50) },
        );
      }

      const outputs = await locateOutputs(ctx.workDir, { aab, debug });
      const missing = Object.entries(outputs)
        .filter(([, v]) => !v)
        .map(([k]) => k);
      if (missing.length) {
        throw new GradleError(
          `Gradle zakończył się sukcesem, ale nie znaleziono plików wynikowych: ${missing.join(', ')} ` +
            `(w ${path.join(androidDir, 'app', 'build', 'outputs')}).`,
        );
      }
      for (const [k, v] of Object.entries(outputs)) ctx.log(`${k}: ${v}`);
      return {
        tasks: gradleTasks({ aab, debug }),
        architectures: architectures ?? [...ARCHITECTURES],
        durationMs: now() - started,
        ...outputs,
      };
    },
  };
}
