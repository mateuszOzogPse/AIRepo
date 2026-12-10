import { copyFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { knownErrorHint } from './known-errors.js';
import { runProcess, ProcessError } from './process.js';

export const MXBUILD_TIMEOUT_MS = 30 * 60 * 1000;

export class MxBuildError extends Error {
  constructor(message, { problems = [], cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'MxBuildError';
    this.problems = problems;
  }
}

/** Katalog `deployment/native` projektu Mendix. */
export const nativeDeploymentDir = (projectFile) =>
  path.join(path.dirname(projectFile), 'deployment', 'native');

/** Argumenty MxBuild (jak Native Mobile Builder). */
export function mxbuildArgs({ projectFile, javaHome, errorsFile, platform = process.platform }) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  const javaExe = P.join(javaHome, 'bin', platform === 'win32' ? 'java.exe' : 'java');
  return [
    `--java-home=${javaHome}`,
    `--java-exe-path=${javaExe}`,
    '--target=deploy',
    '--native-packager',
    '--loose-version-check',
    ...(errorsFile ? [`--write-errors=${errorsFile}`] : []),
    projectFile,
  ];
}

/**
 * Problemy z pliku `--write-errors` (JSON, docs.mendix.com/refguide/mxbuild):
 * `{"problems": [{"name", "severity": "Error|Warning|Deprecation", "message", "locations": [{"module", "document", "element"}]}]}`.
 * Parsowanie tolerancyjne – szukamy rekurencyjnie obiektów z `message` i `severity`.
 * @returns {{severity: string, code?: string, message: string, location?: string}[]}
 */
export function parseMxBuildErrors(json) {
  const out = [];
  // błędy spoza modelu (np. pakowanie natywne): {"errors": [{"message", "details"}], "problems": []}
  if (Array.isArray(json?.errors)) {
    for (const e of json.errors) {
      if (e && typeof e.message === 'string' && !e.severity && !e.type) {
        out.push({ severity: 'Error', message: e.message, general: true });
      }
    }
  }
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    if (typeof node.message === 'string' && (node.severity || node.type)) {
      const loc = Array.isArray(node.locations) ? node.locations[0] : node.location;
      const location =
        typeof loc === 'string'
          ? loc
          : loc
            ? [loc.module, loc.document, loc.element].filter(Boolean).join(' → ')
            : undefined;
      out.push({
        severity: String(node.severity ?? node.type),
        code: node.name ?? node.code,
        message: node.message,
        ...(location && { location }),
      });
      return;
    }
    Object.values(node).forEach(visit);
  };
  visit(json);
  return out;
}

/** Linie wyjścia MxBuild wyglądające na błędy (gdy brak pliku z błędami). */
export function errorLinesFromOutput(lines) {
  return lines
    .filter((l) => /\b(error|errors|exception|failed)\b|\bCE\d{4}\b/i.test(l))
    .slice(0, 30);
}

/** Ścieżki logów wskazane w komunikatach MxBuild („check <plik>.txt for more info”). */
export function referencedLogs(messages) {
  const out = [];
  for (const m of messages) {
    for (const match of m.matchAll(/check\s+(.+?\.(?:txt|log))\s+for more info/gi))
      out.push(match[1]);
  }
  return [...new Set(out)];
}

/** Najważniejsze linie końcówki logu (błędy), a gdy ich brak – ostatnie linie. */
export function logExcerpt(text, max = 20) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const tail = lines.slice(-200);
  const important = tail.filter((l) =>
    /\b(error|exception|failed|cannot|unable|not found|enoent|eperm|eacces)\b/i.test(l),
  );
  const picked = (important.length ? important : tail).slice(-max);
  return picked.map((l) => (l.length > 300 ? `${l.slice(0, 300)}…` : l));
}

function formatProblems(problems) {
  return problems
    .map(
      (p) =>
        `  - ${p.code ? `[${p.code}] ` : ''}${p.message}${p.location ? ` (${p.location})` : ''}`,
    )
    .join('\n');
}

/**
 * Uruchamia MxBuild. Przed uruchomieniem usuwa `deployment/native`, żeby nie użyć nieaktualnego bundla.
 */
export async function runMxBuild({
  mxbuild,
  projectFile: givenProjectFile,
  javaHome,
  log = () => {},
  progress = () => {},
  run = runProcess,
  signal,
  platform,
  realpath = realpathSync.native,
}) {
  // Ścieżka z wielkością liter jak na dysku: Metro (pakowanie natywne w MxBuild) na Windows porównuje
  // ścieżki z rozróżnieniem wielkości liter – „C:\dev\…” przy katalogu „C:\DEV\…” daje
  // „Failed to get the SHA-1 for …\deployment\native\index.js”.
  let projectFile = givenProjectFile;
  try {
    projectFile = realpath(givenProjectFile);
  } catch {
    /* plik niedostępny – zostaje podana ścieżka (błąd zgłosi MxBuild) */
  }
  if (projectFile !== givenProjectFile) {
    log(`Ścieżka projektu wg dysku: ${projectFile} (w konfiguracji: ${givenProjectFile})`, 'debug');
  }
  const nativeDir = nativeDeploymentDir(projectFile);
  await rm(nativeDir, { recursive: true, force: true, maxRetries: 3 });
  const errorsFile = path.join(path.dirname(projectFile), 'deployment', 'mxnb-mxbuild-errors.json');
  await rm(errorsFile, { force: true });
  const args = mxbuildArgs({ projectFile, javaHome, errorsFile, platform });
  for (let attempt = 1; ; attempt++) {
    const lines = [];
    try {
      await run(mxbuild, args, {
        cwd: path.dirname(projectFile),
        env: { JAVA_HOME: javaHome },
        timeoutMs: MXBUILD_TIMEOUT_MS,
        // MxBuild zostawia procesy potomne (watchman, demon Gradle) z odziedziczonym stdout – bez tego
        // mxnb czekałby w nieskończoność po „BUILD FAILED/SUCCEEDED”
        exitGraceMs: 5000,
        signal,
        tailLines: 50,
        onLine: (line) => {
          lines.push(line);
          // pełne wyjście MxBuild na konsoli (decyzja użytkownika – widać, że build trwa) i w build.log
          log(line);
        },
      });
    } catch (err) {
      if (!(err instanceof ProcessError) || err.timedOut || err.code === undefined) throw err;
      let problems = [];
      try {
        problems = parseMxBuildErrors(JSON.parse(await readFile(errorsFile, 'utf8')));
      } catch {
        /* brak pliku / niepoprawny JSON – zostaje wyjście */
      }
      const errors = problems.filter((p) => /error/i.test(p.severity));
      const modelErrors = errors.filter((p) => !p.general);
      const general = errors.filter((p) => p.general);
      const excerpts = [];
      let logsText = '';
      for (const file of referencedLogs(general.map((p) => p.message))) {
        try {
          const text = await readFile(file, 'utf8');
          logsText += text;
          const lines = logExcerpt(text);
          if (lines.length)
            excerpts.push(`Z logu ${file}:\n${lines.map((l) => `    ${l}`).join('\n')}`);
        } catch {
          /* log niedostępny – zostaje sam komunikat */
        }
      }
      // Metro + watchman (pakowanie natywne): przy pierwszym uruchomieniu w danym katalogu bywa
      // „Failed to get the SHA-1 for …index.js”; ponowne uruchomienie przechodzi (tak samo w Studio Pro)
      if (
        attempt === 1 &&
        !modelErrors.length &&
        general.some((p) => /packaging .+ failed/i.test(p.message)) &&
        /Failed to get the SHA-1/i.test(logsText)
      ) {
        log(
          'MxBuild: pakowanie natywne nie powiodło się („Failed to get the SHA-1” – Metro/watchman przy pierwszym uruchomieniu); ponawiam raz.',
          'warn',
        );
        progress('MxBuild: ponowienie pakowania natywnego');
        await rm(errorsFile, { force: true });
        continue;
      }
      const detail = modelErrors.length
        ? `Błędy w modelu (${modelErrors.length}) – popraw je w Studio Pro:\n${formatProblems(modelErrors)}`
        : general.length
          ? `Błąd MxBuild:\n${formatProblems(general)}${excerpts.length ? `\n${excerpts.join('\n')}` : ''}`
          : `Linie z błędami z wyjścia MxBuild:\n${
              errorLinesFromOutput(lines)
                .map((l) => `  ${l}`)
                .join('\n') || '  (brak – pełne wyjście w build.log)'
            }`;
      const why = {
        1: 'błąd wewnętrzny MxBuild',
        2: 'niepoprawne opcje wiersza poleceń',
        3: 'wdrożenie aplikacji nie powiodło się',
      }[err.code];
      // podpowiedzi z katalogu znanych błędów (T3.1): wyjście, logi pakowania, komunikaty błędów
      const hint = knownErrorHint(
        [
          ...(modelErrors.length ? [`Błędy w modelu (${modelErrors.length})`] : []),
          ...errors.map((p) => String(p.message ?? '')),
          ...logsText.split(/\r?\n/),
          ...lines,
        ],
        { step: 'mxbuild' },
      );
      throw new MxBuildError(
        `MxBuild zakończył się kodem ${err.code}${why ? ` (${why})` : ''}.\n${detail}${hint ? `\n${hint}` : ''}`,
        { problems, cause: err },
      );
    }
    break;
  }
  if (
    !(await isFile(path.join(nativeDir, 'bundle', 'android', 'assets', 'index.android.bundle')))
  ) {
    throw new MxBuildError(
      `MxBuild zakończył się bez błędu, ale nie utworzył ${path.join(nativeDir, 'bundle', 'android', 'assets', 'index.android.bundle')}. Sprawdź, czy projekt ma profil natywny (Navigation → Native mobile).`,
    );
  }
}

async function isFile(p) {
  return (await stat(p).catch(() => null))?.isFile() ?? false;
}

async function listFiles(root, rel = '') {
  const out = [];
  for (const e of await readdir(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? path.join(rel, e.name) : e.name;
    if (e.isDirectory()) out.push(...(await listFiles(root, r)));
    else if (e.isFile()) out.push(r);
  }
  return out;
}

/** Odwzorowanie katalogów bundla MxBuild na projekt natywny. */
export const BUNDLE_MAPPING = [
  { from: ['android', 'assets'], to: ['android', 'app', 'src', 'main', 'assets'], required: true },
  { from: ['android', 'res'], to: ['android', 'app', 'src', 'main', 'res'] },
  { from: ['iOS'], to: ['ios', 'Bundle'] },
];

/**
 * Kopiuje bundle z `deployment/native/bundle` do projektu natywnego (bez plików `.map`).
 * @returns {Promise<string[]>} skopiowane pliki (ścieżki względem workDir, z `/`)
 */
export async function copyBundle(nativeDir, workDir) {
  const bundleDir = path.join(nativeDir, 'bundle');
  if (!(await isFile(path.join(bundleDir, 'android', 'assets', 'index.android.bundle')))) {
    throw new MxBuildError(
      `Brak bundla ${path.join(bundleDir, 'android', 'assets', 'index.android.bundle')}. Uruchom MxBuild (skipMxBuild: false) albo „Deploy for native” w Studio Pro.`,
    );
  }
  const copied = [];
  for (const m of BUNDLE_MAPPING) {
    const src = path.join(bundleDir, ...m.from);
    if (!(await stat(src).catch(() => null))?.isDirectory()) continue;
    for (const rel of await listFiles(src)) {
      if (rel.endsWith('.map')) continue;
      const dest = path.join(workDir, ...m.to, rel);
      await mkdir(path.dirname(dest), { recursive: true });
      await copyFile(path.join(src, rel), dest);
      copied.push([...m.to, ...rel.split(path.sep)].join('/'));
    }
  }
  return copied.sort();
}

/** Krok pipeline'u „mxbuild”: MxBuild (o ile nie `skipMxBuild`) + kopiowanie bundla. */
export function createMxBuildStep(config, deps = {}) {
  return {
    id: 'mxbuild',
    title: 'MxBuild i kopiowanie bundla',
    async run(ctx) {
      const projectFile = config.mendix.projectFile;
      const nativeDir = nativeDeploymentDir(projectFile);
      if (config.mendix.skipMxBuild) {
        ctx.log(`skipMxBuild: używam istniejącego ${path.join(nativeDir, 'bundle')}`, 'warn');
      } else {
        const pre = ctx.outputs.preflight ?? {};
        const mxbuild = pre.mxbuild ?? config.mendix.mxbuild;
        const javaHome = pre.javaHomeMxbuild ?? config.javaHome?.mxbuild;
        if (!mxbuild || !javaHome) {
          throw new MxBuildError(
            'Nieznana ścieżka MxBuild lub JDK – uruchom ponownie od kroku preflight.',
          );
        }
        ctx.progress({ message: 'MxBuild (może potrwać kilka minut)' });
        await runMxBuild({
          mxbuild,
          projectFile,
          javaHome,
          log: (l, level) => ctx.log(l, level),
          progress: (message) => ctx.progress({ message }),
          run: deps.run,
          signal: ctx.signal,
          platform: deps.platform,
        });
      }
      const copied = await copyBundle(nativeDir, config.workDir);
      ctx.log(`Skopiowano ${copied.length} plików bundla do projektu natywnego.`);
      return { copied: copied.length, skipped: Boolean(config.mendix.skipMxBuild) };
    },
  };
}
