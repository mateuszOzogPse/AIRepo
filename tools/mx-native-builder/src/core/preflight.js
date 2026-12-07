import { readFileSync, readdirSync, statSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import path from 'node:path';
import { compareVersions, parseJavaVersion } from './versions.js';
import { readMendixVersion } from './mendix-project.js';
import { runProcess } from './process.js';

/** Minimalna wersja Node.js (D4). */
export const MIN_NODE = '22.13.0';

export const REQUIREMENTS = JSON.parse(
  readFileSync(new URL('../../resources/requirements.json', import.meta.url), 'utf8'),
);

const GB = 1024 ** 3;
// Zmierzone na Windows (2026-12-07): release + debug, 4 architektury – > 11,7 GB w workDir i cache Gradle.
export const DISK_ERROR_BYTES = 10 * GB;
export const DISK_WARN_BYTES = 25 * GB;
export const WORKDIR_MAX_LENGTH = 40;

/** Błąd preflight – lista nieudanych sprawdzeń z instrukcją naprawy. */
export class PreflightError extends Error {
  constructor(results) {
    const failed = results.filter((r) => r.status === 'error');
    super(
      `Środowisko nie spełnia wymagań (${failed.length}):\n` +
        failed
          .map((r) => `  ✗ ${r.label}: ${r.message}${r.fix ? `\n    Naprawa: ${r.fix}` : ''}`)
          .join('\n'),
    );
    this.name = 'PreflightError';
    this.results = results;
  }
}

/** Domyślne zależności (prawdziwy system). W testach podmieniane. */
export function realDeps() {
  return {
    platform: process.platform,
    env: process.env,
    nodeVersion: process.versions.node,
    isFile: (p) => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false,
    isDir: (p) => statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false,
    readdir: (p) => {
      try {
        return readdirSync(p);
      } catch {
        return [];
      }
    },
    exec: async (cmd, args) => {
      try {
        const r = await runProcess(cmd, args, {
          capture: true,
          timeoutMs: 30000,
          allowedExitCodes: [0, 1],
        });
        return { code: r.code, stdout: r.stdout, stderr: r.stderr };
      } catch (err) {
        return { code: -1, stdout: '', stderr: err.message };
      }
    },
    statfs: (p) => statfs(p),
    readMendixVersion,
  };
}

const ok = (id, label, value, extra = {}) => ({ id, label, status: 'ok', value, ...extra });
const warn = (id, label, value, message, fix) => ({
  id,
  label,
  status: 'warn',
  value,
  message,
  fix,
});
const fail = (id, label, value, message, fix) => ({
  id,
  label,
  status: 'error',
  value,
  message,
  fix,
});

/**
 * Sprawdza środowisko. Każdy brak = osobny wynik z instrukcją naprawy.
 * @param {object} config  zwalidowana konfiguracja (T1.6)
 * @param {Partial<ReturnType<typeof realDeps>>} [deps]
 * @returns {Promise<{ok: boolean, results: object[], info: object}>}
 */
export async function runPreflight(config, deps = {}) {
  const d = { ...realDeps(), ...deps };
  const P = d.platform === 'win32' ? path.win32 : path.posix;
  const exe = (name) => (d.platform === 'win32' ? `${name}.exe` : name);
  const results = [];
  const info = {};
  const skipMx = Boolean(config.mendix?.skipMxBuild);

  // --- Node.js ---
  // D4 (zmiana 2026-12-07): Node ≥ 22; 22.13 – pierwsza 22.x z `node:sqlite` bez flagi (odczyt .mpr).
  const nodeReq = MIN_NODE;
  if (compareVersions(d.nodeVersion, nodeReq) >= 0) {
    results.push(ok('node', 'Node.js', d.nodeVersion));
  } else {
    results.push(
      fail(
        'node',
        'Node.js',
        d.nodeVersion,
        `wymagana wersja ≥ ${nodeReq}, zainstalowana ${d.nodeVersion}`,
        `zainstaluj Node.js 22 LTS (najnowszą 22.x) lub 24 LTS z https://nodejs.org (albo nvm-windows: nvm install 22 && nvm use 22)`,
      ),
    );
  }

  // --- Wersja Mendix ---
  try {
    info.mendixVersion = await d.readMendixVersion(config.mendix.projectFile);
    results.push(ok('mendix', 'Projekt Mendix', info.mendixVersion));
  } catch (err) {
    results.push(
      fail(
        'mendix',
        'Projekt Mendix',
        '—',
        err.message,
        'sprawdź mendix.projectFile; zamknij projekt w Studio Pro, jeśli plik jest zablokowany',
      ),
    );
  }

  // --- MxBuild ---
  if (skipMx) {
    results.push({
      id: 'mxbuild',
      label: 'MxBuild',
      status: 'skip',
      value: 'pominięty (skipMxBuild)',
    });
  } else if (!info.mendixVersion && !config.mendix.mxbuild) {
    // przyczyna (nieczytelny .mpr) jest już zgłoszona – nie dublujemy błędu
    results.push({
      id: 'mxbuild',
      label: 'MxBuild',
      status: 'skip',
      value: 'nie sprawdzono (nieznana wersja Mendix)',
    });
  } else {
    const found = findMxBuild(config, info.mendixVersion, d, P);
    if (found.path) {
      info.mxbuild = found.path;
      results.push(ok('mxbuild', 'MxBuild', found.path));
    } else {
      results.push(fail('mxbuild', 'MxBuild', '—', found.message, found.fix));
    }
  }

  // --- JDK ---
  const javaMx = config.javaHome?.mxbuild ?? d.env.JAVA_HOME;
  const javaGradle = config.javaHome?.gradle ?? d.env.JAVA_HOME;
  if (!skipMx) {
    const want = REQUIREMENTS.mendix.javaVersion;
    const r = await checkJdk(
      'jdkMxbuild',
      `JDK dla MxBuild`,
      javaMx,
      'javaHome.mxbuild',
      d,
      P,
      exe,
    );
    if (r.status === 'ok') {
      if (r.major < want) {
        r.status = 'error';
        r.message = `wymagany JDK ${want}, znaleziono ${r.major}`;
        r.fix = `zainstaluj JDK ${want} (np. Eclipse Temurin) i ustaw javaHome.mxbuild`;
      } else if (r.major > want) {
        r.status = 'warn';
        r.message = `projekt wymaga JDK ${want}, znaleziono nowszy ${r.major} – może nie działać`;
      }
      info.javaHomeMxbuild = javaMx;
    }
    results.push(r);
  }
  {
    const rec = REQUIREMENTS.android.gradleJdk.recommended;
    const min = REQUIREMENTS.android.gradleJdk.compileTarget;
    // D18: JDK 21 zweryfikowany na Windows (3 buildy) – akceptowany bez ostrzeżenia, jak 17
    const accepted = REQUIREMENTS.android.gradleJdk.accepted ?? [rec];
    const r = await checkJdk(
      'jdkGradle',
      'JDK dla Gradle',
      javaGradle,
      'javaHome.gradle',
      d,
      P,
      exe,
    );
    if (r.status === 'ok') {
      if (r.major < min) {
        r.status = 'error';
        r.message = `wymagany JDK ≥ ${min}, znaleziono ${r.major}`;
        r.fix = `zainstaluj JDK ${rec} (np. Eclipse Temurin) i ustaw javaHome.gradle`;
      } else if (!accepted.includes(r.major)) {
        r.status = 'warn';
        r.message = `zweryfikowane JDK: ${accepted.join(', ')}; build na JDK ${r.major} nie został sprawdzony`;
        r.fix = `w razie błędów Gradle/Kotlin zainstaluj JDK ${rec} albo ${accepted.at(-1)} i ustaw javaHome.gradle`;
      }
      info.javaHomeGradle = javaGradle;
    }
    results.push(r);
  }

  // --- Android SDK ---
  results.push(...checkAndroidSdk(config, d, P, info));

  // --- Katalog roboczy ---
  results.push(...(await checkWorkDir(config.workDir, d, P)));

  return { ok: results.every((r) => r.status !== 'error'), results, info };
}

function findMxBuild(config, mendixVersion, d, P) {
  if (config.mendix.mxbuild) {
    return d.isFile(config.mendix.mxbuild)
      ? { path: config.mendix.mxbuild }
      : {
          message: `nie znaleziono ${config.mendix.mxbuild}`,
          fix: 'popraw mendix.mxbuild w build-config.json',
        };
  }
  const fix =
    `zainstaluj Mendix Studio Pro ${mendixVersion ?? ''} albo podaj ścieżkę w mendix.mxbuild`.replace(
      '  ',
      ' ',
    );
  if (d.platform !== 'win32') {
    return { message: 'autodetekcja MxBuild działa tylko na Windows', fix: 'podaj mendix.mxbuild' };
  }
  if (!mendixVersion)
    return { message: 'nieznana wersja Mendix – nie można wyszukać MxBuild', fix };
  const roots = [
    d.env.ProgramFiles ?? 'C:\\Program Files',
    d.env.LOCALAPPDATA ? P.join(d.env.LOCALAPPDATA, 'Programs') : null,
  ].filter(Boolean);
  const tried = [];
  for (const root of roots) {
    const base = P.join(root, 'Mendix');
    // katalogi instalacji: „11.17.0” albo „11.17.0.12345”
    const dirs = d
      .readdir(base)
      .filter((n) => n === mendixVersion || n.startsWith(`${mendixVersion}.`))
      .sort((a, b) => compareVersions(b, a));
    for (const dir of dirs) {
      const candidate = P.join(base, dir, 'modeler', 'mxbuild.exe');
      if (d.isFile(candidate)) return { path: candidate };
      tried.push(candidate);
    }
    tried.push(P.join(base, `${mendixVersion}*`, 'modeler', 'mxbuild.exe'));
  }
  return {
    message: `nie znaleziono MxBuild ${mendixVersion} (sprawdzono: ${tried.join('; ')})`,
    fix,
  };
}

async function checkJdk(id, label, home, field, d, P, exe) {
  if (!home) {
    return fail(
      id,
      label,
      '—',
      'nie ustawiono JDK',
      `ustaw ${field} w build-config.json albo zmienną JAVA_HOME`,
    );
  }
  const java = P.join(home, 'bin', exe('java'));
  if (!d.isFile(java)) {
    return fail(
      id,
      label,
      home,
      `brak ${java}`,
      `sprawdź ${field} / JAVA_HOME – musi wskazywać katalog JDK`,
    );
  }
  const res = await d.exec(java, ['-version']);
  const parsed = parseJavaVersion(`${res.stderr}\n${res.stdout}`);
  if (!parsed) {
    return fail(
      id,
      label,
      home,
      `nie można odczytać wersji (${java} -version)`,
      `sprawdź instalację JDK w ${home}`,
    );
  }
  return { ...ok(id, label, `${parsed.full} (${home})`), major: parsed.major };
}

function checkAndroidSdk(config, d, P, info) {
  const label = 'Android SDK';
  const localSdk =
    d.platform === 'win32' && d.env.LOCALAPPDATA
      ? P.join(d.env.LOCALAPPDATA, 'Android', 'Sdk')
      : null;
  const candidates = [
    config.androidHome,
    d.env.ANDROID_HOME,
    d.env.ANDROID_SDK_ROOT,
    localSdk,
  ].filter(Boolean);
  const sdk = candidates.find((c) => d.isDir(c));
  if (!sdk) {
    return [
      fail(
        'androidSdk',
        label,
        '—',
        candidates.length
          ? `katalog nie istnieje: ${candidates.join('; ')}`
          : 'nie ustawiono ANDROID_HOME',
        'zainstaluj Android Studio lub command-line tools i ustaw zmienną ANDROID_HOME (albo androidHome w build-config.json)',
      ),
    ];
  }
  info.androidHome = sdk;
  const results = [ok('androidSdk', label, sdk)];
  const sdkmanager = P.join(
    sdk,
    'cmdline-tools',
    'latest',
    'bin',
    d.platform === 'win32' ? 'sdkmanager.bat' : 'sdkmanager',
  );
  // nowsze SDK instaluje platformę API N w `platforms/android-N.0` (pakiet `platforms;android-N.0`)
  const pkgDirs = (pkg) => {
    const dirs = [P.join(sdk, ...pkg.split(';'))];
    if (/^platforms;android-\d+$/.test(pkg)) dirs.push(`${dirs[0]}.0`);
    return dirs;
  };
  const missing = REQUIREMENTS.android.sdkPackages.filter(
    (pkg) => !pkgDirs(pkg).some((dir) => d.isDir(dir)),
  );
  for (const pkg of REQUIREMENTS.android.sdkPackages) {
    const id = `sdk:${pkg}`;
    if (missing.includes(pkg)) {
      results.push(
        fail(
          id,
          `SDK: ${pkg}`,
          '—',
          'brak komponentu',
          `"${sdkmanager}" "${pkg}"  (albo Android Studio → SDK Manager)`,
        ),
      );
    } else {
      results.push(ok(id, `SDK: ${pkg}`, 'zainstalowany'));
    }
  }
  if (d.isFile(P.join(sdk, 'licenses', 'android-sdk-license'))) {
    results.push(ok('sdkLicenses', 'Licencje SDK', 'zaakceptowane'));
  } else {
    results.push(
      fail(
        'sdkLicenses',
        'Licencje SDK',
        '—',
        'licencje Android SDK nie zostały zaakceptowane',
        `"${sdkmanager}" --licenses`,
      ),
    );
  }
  return results;
}

async function checkWorkDir(workDir, d, P) {
  const results = [];
  // wolne miejsce – na najbliższym istniejącym katalogu nadrzędnym
  let probe = workDir;
  while (!d.isDir(probe) && P.dirname(probe) !== probe) probe = P.dirname(probe);
  try {
    const s = await d.statfs(probe);
    const free = Number(s.bavail) * Number(s.bsize);
    const txt = `${(free / GB).toFixed(1)} GB wolne (${probe})`;
    if (free < DISK_ERROR_BYTES) {
      results.push(
        fail(
          'disk',
          'Miejsce na dysku',
          txt,
          `za mało miejsca – potrzeba ≥ ${DISK_ERROR_BYTES / GB} GB (zalecane ${DISK_WARN_BYTES / GB} GB)`,
          'zwolnij miejsce lub wskaż workDir na innym dysku',
        ),
      );
    } else if (free < DISK_WARN_BYTES) {
      results.push(
        warn(
          'disk',
          'Miejsce na dysku',
          txt,
          `zalecane ≥ ${DISK_WARN_BYTES / GB} GB (Gradle, NDK, node_modules)`,
        ),
      );
    } else {
      results.push(ok('disk', 'Miejsce na dysku', txt));
    }
  } catch (err) {
    results.push(warn('disk', 'Miejsce na dysku', '—', `nie można sprawdzić: ${err.message}`));
  }

  if (d.platform === 'win32') {
    const problems = [];
    if (workDir.length > WORKDIR_MAX_LENGTH)
      problems.push(`ścieżka ma ${workDir.length} znaków (zalecane ≤ ${WORKDIR_MAX_LENGTH})`);
    if (/\s/.test(workDir)) problems.push('zawiera spacje');
    // eslint-disable-next-line no-control-regex
    if (/[^\x00-\x7F]/.test(workDir)) problems.push('zawiera znaki spoza ASCII');
    if (problems.length) {
      results.push(
        warn(
          'workDir',
          'Katalog roboczy',
          workDir,
          `${problems.join(', ')} – natywny build C++ (CMake/NDK) może się nie udać`,
          'ustaw krótki workDir bez spacji, np. C:\\Users\\<login>\\mxnb\\MojaApka albo C:\\DEV\\mxnb\\MojaApka',
        ),
      );
    } else {
      results.push(ok('workDir', 'Katalog roboczy', workDir));
    }

    const reg = await d.exec('reg', [
      'query',
      'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem',
      '/v',
      'LongPathsEnabled',
    ]);
    if (/LongPathsEnabled\s+REG_DWORD\s+0x0*1\b/i.test(reg.stdout)) {
      results.push(ok('longPaths', 'Długie ścieżki (LongPathsEnabled)', 'włączone'));
    } else {
      results.push(
        warn(
          'longPaths',
          'Długie ścieżki (LongPathsEnabled)',
          'wyłączone',
          'Windows ogranicza ścieżki do 260 znaków – build może się nie udać przy długim workDir',
          'PowerShell jako administrator: New-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force',
        ),
      );
    }
  } else {
    results.push(ok('workDir', 'Katalog roboczy', workDir));
  }
  return results;
}

const ICON = { ok: '✓', warn: '!', error: '✗', skip: '–' };

/** Tabela podsumowania (tekst). */
export function formatPreflightTable(results) {
  const w = Math.max(...results.map((r) => r.label.length));
  const lines = results.map((r) => `  ${ICON[r.status]} ${r.label.padEnd(w)}  ${r.value ?? ''}`);
  const notes = results
    .filter((r) => r.status === 'warn' || r.status === 'error')
    .map(
      (r) =>
        `  ${ICON[r.status]} ${r.label}: ${r.message}${r.fix ? `\n      Naprawa: ${r.fix}` : ''}`,
    );
  return ['Sprawdzenie środowiska:', ...lines, ...(notes.length ? ['', ...notes] : [])].join('\n');
}

/** Krok pipeline'u „preflight” (krok 0). Wynik (`info`) trafia do `state.outputs.preflight`. */
export function createPreflightStep(config, deps) {
  return {
    id: 'preflight',
    title: 'Sprawdzenie środowiska',
    async run(ctx) {
      const { ok: passed, results, info } = await runPreflight(config, deps);
      for (const line of formatPreflightTable(results).split('\n')) ctx.log(line);
      if (!passed) throw new PreflightError(results);
      return info;
    },
  };
}
