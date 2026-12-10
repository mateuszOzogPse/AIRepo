import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { knownErrorHint } from './known-errors.js';
import { runProcess } from './process.js';
import { REQUIREMENTS } from './preflight.js';
import { serializeTemplateConfig } from './template-config.js';
import { compareVersions } from './versions.js';

export const NPM_TIMEOUT_MS = 30 * 60 * 1000;
export const TOOLKIT_PACKAGE = '@mendix/native-mobile-toolkit';

export class ConfigureError extends Error {
  constructor(message, opts) {
    super(message, opts);
    this.name = 'ConfigureError';
  }
}

/**
 * Wersja toolkitu przypięta dla danej wersji szablonu (`resources/requirements.json` → nativeTemplate),
 * albo null, gdy dla tej wersji szablonu nie mamy przypięcia (wtedy zostaje wersja z package-lock.json).
 */
export function pinnedToolkitVersion(templateVersion, requirements = REQUIREMENTS) {
  const nt = requirements.nativeTemplate;
  const m = /^>=(\S+)\s+<(\S+)$/.exec(nt.range);
  if (!templateVersion || !m) return null;
  const inRange =
    compareVersions(templateVersion, m[1]) >= 0 && compareVersions(templateVersion, m[2]) < 0;
  return inRange ? nt.toolkit.split('@').pop() : null;
}

async function installedToolkitVersion(workDir) {
  try {
    const pkg = JSON.parse(
      await readFile(
        path.join(workDir, 'node_modules', ...TOOLKIT_PACKAGE.split('/'), 'package.json'),
        'utf8',
      ),
    );
    return pkg.version;
  } catch {
    return null;
  }
}

/** Znacznik ostatniej udanej instalacji (w node_modules – znika razem z nim). */
export const INSTALL_MARKER = path.join('node_modules', '.mxnb-install.json');
/** Kopia package-lock.json po instalacji – przywracana, gdy npm install jest pomijany. */
const SAVED_LOCK = path.join('node_modules', '.mxnb-package-lock.json');
/** Pliki i katalogi, od których zależy wynik `npm install` (T3.2). */
export const INSTALL_INPUTS = ['package.json', 'package-lock.json', '.npmrc', 'patches'];

async function listTree(root, rel) {
  const abs = path.join(root, rel);
  let st;
  try {
    st = await stat(abs);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  if (st.isFile()) return [rel];
  if (!st.isDirectory()) return [];
  const out = [];
  for (const e of (await readdir(abs)).sort())
    out.push(...(await listTree(root, path.join(rel, e))));
  return out;
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/**
 * Hash wejść `npm install`: package.json, package-lock.json, .npmrc i łatki (skróty zawartości) + wersja Node
 * i platforma. Ścieżki zawsze z „/”, żeby wynik nie zależał od systemu.
 * `lockAlias` – package-lock.json przepisany przez poprzednią instalację (`after`) liczy się jak plik sprzed
 * niej (`before`), więc `--from configure` po udanej instalacji też ją pomija.
 * @returns {Promise<{ hash: string, lockSha: string|null }>}
 */
export async function installInputsHash(
  workDir,
  { node = process.versions.node, platform = process.platform, lockAlias } = {},
) {
  const h = createHash('sha256');
  h.update(`node ${node} ${platform}\n`);
  let lockSha = null;
  for (const input of INSTALL_INPUTS) {
    for (const rel of await listTree(workDir, input)) {
      const name = rel.split(path.sep).join('/');
      let digest = sha256(await readFile(path.join(workDir, rel)));
      if (name === 'package-lock.json') {
        if (lockAlias && digest === lockAlias.after) digest = lockAlias.before;
        lockSha = digest;
      }
      h.update(`${name}\n${digest}\n`);
    }
  }
  return { hash: h.digest('hex'), lockSha };
}

async function readMarker(workDir) {
  try {
    return JSON.parse(await readFile(path.join(workDir, INSTALL_MARKER), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Uruchamia `fn`, a co `intervalMs` zgłasza postęp „<label> – trwa (N min M s)”, żeby przy długim
 * cichym poleceniu (npm install) było widać, że narzędzie pracuje.
 */
export async function withHeartbeat(ctx, label, fn, intervalMs = 30_000) {
  const started = Date.now();
  const timer = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    ctx.progress({ message: `${label} – trwa (${Math.floor(s / 60)} min ${s % 60} s)` });
  }, intervalMs);
  try {
    return await fn();
  } finally {
    clearInterval(timer);
  }
}

/** Krok pipeline'u „configure”: `config.json`, `npm install`, `npm run configure` (D7). */
export function createConfigureStep(config, deps = {}) {
  const run = deps.run ?? runProcess;
  const heartbeatMs = deps.heartbeatMs ?? 30_000;
  return {
    id: 'configure',
    title: 'Konfiguracja projektu natywnego (npm install, native-mobile-toolkit)',
    async run(ctx) {
      const workDir = config.workDir;
      const npmOpts = (extra = {}) => ({
        cwd: workDir,
        timeoutMs: NPM_TIMEOUT_MS,
        signal: ctx.signal,
        onLine: (l) => ctx.log(l, 'debug'),
        ...extra,
      });
      // ostatnie linie wyjścia npm – do rozpoznania znanych błędów (katalog T3.1)
      const seen = [];
      const npm = async (label, args, onLine) => {
        try {
          return await run(
            'npm',
            args,
            npmOpts({
              onLine: (l, stream) => {
                seen.push(l);
                if (seen.length > 2000) seen.splice(0, seen.length - 2000);
                onLine(l, stream);
              },
            }),
          );
        } catch (err) {
          if (ctx.signal?.aborted) throw err;
          const hint = knownErrorHint([...seen, ...(err.tail ?? []), String(err.message ?? '')], {
            step: 'configure',
          });
          if (!hint) throw err;
          throw new ConfigureError(`${label} nie powiódł się: ${err.message}\n${hint}`, {
            cause: err,
          });
        }
      };

      await writeFile(path.join(workDir, 'config.json'), serializeTemplateConfig(config), 'utf8');
      ctx.log('Zapisano config.json');

      // T3.2: npm install tylko, gdy zmieniły się jego wejścia (node_modules zostaje między buildami)
      const marker = await readMarker(workDir);
      const { hash, lockSha } = await installInputsHash(workDir, {
        ...deps.hashEnv,
        lockAlias: marker?.lockAfter
          ? { after: marker.lockAfter, before: marker.lockBefore }
          : null,
      });
      let npmInstall;
      if (marker?.hash === hash) {
        npmInstall = 'skipped';
        ctx.log(
          'npm install pominięty – package.json, package-lock.json, .npmrc i łatki bez zmian od ostatniej ' +
            'instalacji (pełna instalacja: mxnb run --clean).',
        );
        // to, co npm install robi poza instalacją: preinstall (usuwa pliki z listy stale_files szablonu)
        // i zapis package-lock.json z dopisanymi zależnościami natywnymi
        await npm('npm run preinstall', ['run', 'preinstall', '--if-present'], (l) =>
          ctx.log(l, 'debug'),
        );
        await copyFile(
          path.join(workDir, SAVED_LOCK),
          path.join(workDir, 'package-lock.json'),
        ).catch((err) => {
          if (err.code !== 'ENOENT') throw err;
        });
      } else {
        npmInstall = 'done';
        // przerwana instalacja nie może zostać uznana za kompletną
        await rm(path.join(workDir, INSTALL_MARKER), { force: true });
        ctx.progress({ message: 'npm install (pierwszy raz może potrwać kilka minut)' });
        // wyjście npm na konsoli (ostrzeżenia, „added N packages”) + co 30 s informacja, że trwa
        await withHeartbeat(
          ctx,
          'npm install',
          () => npm('npm install', ['install', '--no-audit', '--no-fund'], (l) => ctx.log(l)),
          heartbeatMs,
        );
        await mkdir(path.join(workDir, 'node_modules'), { recursive: true });
        let lockAfter = null;
        try {
          const lock = await readFile(path.join(workDir, 'package-lock.json'));
          lockAfter = sha256(lock);
          await writeFile(path.join(workDir, SAVED_LOCK), lock);
        } catch (err) {
          if (err.code !== 'ENOENT') throw err;
        }
        await writeFile(
          path.join(workDir, INSTALL_MARKER),
          JSON.stringify(
            { hash, lockBefore: lockSha, lockAfter, installedAt: new Date().toISOString() },
            null,
            2,
          ) + '\n',
          'utf8',
        );
      }

      const templateVersion = ctx.outputs.template?.templateVersion ?? null;
      const pinned = pinnedToolkitVersion(templateVersion);
      let toolkit = await installedToolkitVersion(workDir);
      if (pinned && toolkit !== pinned) {
        ctx.log(
          `native-mobile-toolkit ${toolkit ?? '(brak)'} → przypięta wersja ${pinned}`,
          'warn',
        );
        await npm(
          `npm install ${TOOLKIT_PACKAGE}@${pinned}`,
          ['install', '--no-save', '--no-audit', '--no-fund', `${TOOLKIT_PACKAGE}@${pinned}`],
          (l) => ctx.log(l, 'debug'),
        );
        toolkit = await installedToolkitVersion(workDir);
      }
      if (!toolkit) {
        throw new ConfigureError(
          `Po npm install brak pakietu ${TOOLKIT_PACKAGE} w ${path.join(workDir, 'node_modules')}.`,
        );
      }
      if (!pinned)
        ctx.log(
          `Brak przypiętej wersji toolkitu dla szablonu ${templateVersion} – używam ${toolkit} z package-lock.json.`,
          'warn',
        );

      ctx.progress({ message: `native-mobile-toolkit ${toolkit} configure` });
      await npm('npm run configure', ['run', 'configure'], (l) => ctx.log(l));
      return { toolkitVersion: toolkit, npmInstall };
    },
  };
}
