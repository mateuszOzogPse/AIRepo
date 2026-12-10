import { readFile, writeFile } from 'node:fs/promises';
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

      ctx.progress({ message: 'npm install (pierwszy raz może potrwać kilka minut)' });
      // wyjście npm na konsoli (ostrzeżenia, „added N packages”) + co 30 s informacja, że trwa
      await withHeartbeat(
        ctx,
        'npm install',
        () => npm('npm install', ['install', '--no-audit', '--no-fund'], (l) => ctx.log(l)),
        heartbeatMs,
      );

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
      return { toolkitVersion: toolkit };
    },
  };
}
