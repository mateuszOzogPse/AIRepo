import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { nativeDeploymentDir } from './mxbuild.js';

/** Pakiety wymagane przez capabilities (wersje z `.mx/known_dependencies.json` szablonu). */
export const CAPABILITY_PACKAGES = {
  pushNotifications: ['@react-native-firebase/app', '@react-native-firebase/messaging'],
  crashlytics: ['@react-native-firebase/app', '@react-native-firebase/crashlytics'],
  maps: ['react-native-maps'],
  localNotifications: ['react-native-notify-kit'],
};

export class NativeDepsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NativeDepsError';
  }
}

async function readJson(file) {
  return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
}

async function listJson(dir, recursive) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  const out = [];
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && recursive && e.name !== 'node_modules')
      out.push(...(await listJson(p, true)));
    else if (e.isFile() && e.name.endsWith('.json')) out.push(p);
  }
  return out.sort();
}

/**
 * Zbiera zależności natywne z wyniku MxBuild:
 * `deployment/native/widgets/*.json` (bez `dependencies.json` – to licencje) i
 * `deployment/native/javascript-actions/**\/*.json` (format jak widgetów – do potwierdzenia, T0.1).
 * @returns {Promise<{name: string, version: string, source: string}[]>}
 */
export async function collectMxBuildDependencies(nativeDir) {
  const files = [
    ...(await listJson(path.join(nativeDir, 'widgets'), false)).filter(
      (f) => path.basename(f) !== 'dependencies.json',
    ),
    ...(await listJson(path.join(nativeDir, 'javascript-actions'), true)),
  ];
  const out = [];
  for (const file of files) {
    let json;
    try {
      json = await readJson(file);
    } catch (err) {
      throw new NativeDepsError(`Niepoprawny JSON w ${file}: ${err.message}`);
    }
    const deps = json?.nativeDependencies;
    if (!deps || typeof deps !== 'object') continue;
    const source = path.relative(nativeDir, file).split(path.sep).join('/');
    for (const [name, version] of Object.entries(deps))
      out.push({ name, version: String(version), source });
  }
  return out;
}

/** Zależności włączonych capabilities. */
export function capabilityDependencies(capabilities, knownDependencies) {
  const out = [];
  for (const [cap, packages] of Object.entries(CAPABILITY_PACKAGES)) {
    if (!capabilities?.[cap]?.enabled) continue;
    for (const name of packages) {
      const version = knownDependencies?.[name];
      if (!version) {
        throw new NativeDepsError(
          `Brak wersji pakietu ${name} (capability ${cap}) w .mx/known_dependencies.json szablonu.`,
        );
      }
      out.push({ name, version, source: `capability ${cap}` });
    }
  }
  return out;
}

/** Scalanie; ta sama paczka w różnych wersjach → błąd z listą źródeł. */
export function mergeDependencies(entries) {
  const byName = new Map();
  for (const e of entries) {
    if (!byName.has(e.name)) byName.set(e.name, []);
    byName.get(e.name).push(e);
  }
  const conflicts = [];
  const merged = {};
  for (const [name, list] of byName) {
    const versions = [...new Set(list.map((e) => e.version))];
    if (versions.length > 1) {
      conflicts.push(`  - ${name}: ${list.map((e) => `${e.version} (${e.source})`).join(', ')}`);
    } else {
      merged[name] = versions[0];
    }
  }
  if (conflicts.length) {
    throw new NativeDepsError(
      `Konflikt wersji zależności natywnych – zaktualizuj widgety/moduły do zgodnych wersji:\n${conflicts.join('\n')}`,
    );
  }
  return Object.fromEntries(
    Object.keys(merged)
      .sort()
      .map((k) => [k, merged[k]]),
  );
}

const sortKeys = (obj) =>
  Object.fromEntries(
    Object.keys(obj)
      .sort()
      .map((k) => [k, obj[k]]),
  );

/**
 * Zapis jak Native Mobile Builder: `.native_dependencies` (wcięcie 4), `.dependencies` (`{}`),
 * dopisanie do `package.json` z sortowaniem `dependencies`, usunięcie `.mx/known_dependencies.json`.
 * @returns {Promise<{added: string[], changed: string[]}>}
 */
export async function writeNativeDependencies(workDir, deps, { log = () => {} } = {}) {
  await writeFile(
    path.join(workDir, '.native_dependencies'),
    JSON.stringify(deps, null, 4) + '\n',
    'utf8',
  );
  await writeFile(path.join(workDir, '.dependencies'), '{}\n', 'utf8');
  const pkgFile = path.join(workDir, 'package.json');
  const pkg = await readJson(pkgFile);
  const current = pkg.dependencies ?? {};
  const added = [];
  const changed = [];
  for (const [name, version] of Object.entries(deps)) {
    if (!(name in current)) added.push(name);
    else if (current[name] !== version) {
      changed.push(name);
      log(
        `package.json: ${name} ${current[name]} → ${version} (wymagane przez widget/moduł)`,
        'warn',
      );
    }
    current[name] = version;
  }
  pkg.dependencies = sortKeys(current);
  await writeFile(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  await rm(path.join(workDir, '.mx', 'known_dependencies.json'), { force: true });
  return { added, changed };
}

/** Krok pipeline'u „native-deps”. */
export function createNativeDepsStep(config) {
  return {
    id: 'native-deps',
    title: 'Zależności natywne',
    async run(ctx) {
      const workDir = config.workDir;
      let known = {};
      try {
        known = await readJson(path.join(workDir, '.mx', 'known_dependencies.json'));
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
        if (
          Object.entries(CAPABILITY_PACKAGES).some(([c]) => config.app.capabilities?.[c]?.enabled)
        ) {
          throw new NativeDepsError(
            'Brak .mx/known_dependencies.json w szablonie – uruchom ponownie od kroku template.',
          );
        }
      }
      const entries = [
        ...(await collectMxBuildDependencies(nativeDeploymentDir(config.mendix.projectFile))),
        ...capabilityDependencies(config.app.capabilities, known),
      ];
      const deps = mergeDependencies(entries);
      for (const [n, v] of Object.entries(deps)) ctx.log(`  ${n}@${v}`);
      const { added, changed } = await writeNativeDependencies(workDir, deps, { log: ctx.log });
      ctx.log(
        `Zależności natywne: ${Object.keys(deps).length} (nowe w package.json: ${added.length}, zmienione: ${changed.length}).`,
      );
      return { dependencies: deps, added, changed };
    },
  };
}
