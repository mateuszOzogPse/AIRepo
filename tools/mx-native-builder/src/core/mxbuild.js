import { copyFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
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
  projectFile,
  javaHome,
  log = () => {},
  run = runProcess,
  signal,
  platform,
}) {
  const nativeDir = nativeDeploymentDir(projectFile);
  await rm(nativeDir, { recursive: true, force: true, maxRetries: 3 });
  const errorsFile = path.join(path.dirname(projectFile), 'deployment', 'mxnb-mxbuild-errors.json');
  await rm(errorsFile, { force: true });
  const args = mxbuildArgs({ projectFile, javaHome, errorsFile, platform });
  const lines = [];
  try {
    await run(mxbuild, args, {
      cwd: path.dirname(projectFile),
      env: { JAVA_HOME: javaHome },
      timeoutMs: MXBUILD_TIMEOUT_MS,
      signal,
      tailLines: 50,
      onLine: (line) => {
        lines.push(line);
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
    const detail = errors.length
      ? `Błędy w modelu (${errors.length}) – popraw je w Studio Pro:\n${formatProblems(errors)}`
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
    throw new MxBuildError(
      `MxBuild zakończył się kodem ${err.code}${why ? ` (${why})` : ''}.\n${detail}`,
      { problems, cause: err },
    );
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
          log: (l) => ctx.log(l),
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
