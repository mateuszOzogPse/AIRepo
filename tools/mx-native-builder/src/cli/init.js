import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PERMISSIONS, DEFAULT_CAPABILITIES, validateConfig } from '../config/config.js';
import { ARCHITECTURES } from '../core/gradle.js';

const SCHEMA_PATH = fileURLToPath(new URL('../config/build-config.schema.json', import.meta.url));

const RE_IDENTIFIER = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const RE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Capabilities pokazywane w kreatorze (v1 – Android). Pozostałe zostają domyślne (wyłączone). */
export const CAPABILITY_CHOICES = [
  { value: 'deepLink', label: 'Deep link (schemat URL aplikacji)' },
  { value: 'maps', label: 'Mapy Google (Android)' },
  { value: 'pushNotifications', label: 'Powiadomienia push (Firebase)' },
  { value: 'firebaseAndroid', label: 'Firebase (Android)' },
  { value: 'crashlytics', label: 'Crashlytics (Firebase)' },
  { value: 'localNotifications', label: 'Powiadomienia lokalne' },
];

const OPTIONAL_ANDROID_PERMISSIONS = DEFAULT_PERMISSIONS.filter(
  (p) => p.platform === 'android' && !p.required,
);

/** Domyślny identyfikator jak w Native Mobile Builder: `myapp.<nazwa małymi literami>`. */
export function defaultIdentifier(appName) {
  const seg = appName.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return `myapp.${/^[a-z]/.test(seg) ? seg : `app${seg}`}`;
}

function findMprFiles(dir) {
  try {
    return readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.mpr'));
  } catch {
    return [];
  }
}

/**
 * Zadaje pytania i zwraca obiekt `build-config.json` (przed walidacją).
 * @param {import('./prompter.js').Prompter} p
 * @param {{configDir: string, platform?: NodeJS.Platform}} opts
 */
export async function runInitWizard(
  p,
  { configDir, platform = process.platform, homeDir = os.homedir() },
) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  // system plików jest zawsze prawdziwy – `platform` wpływa tylko na wartości domyślne
  const abs = (v) => path.resolve(configDir, v);
  const isFile = (v) => statSync(abs(v), { throwIfNoEntry: false })?.isFile() ?? false;
  const isDir = (v) => statSync(abs(v), { throwIfNoEntry: false })?.isDirectory() ?? false;
  const fileExists = (v) => (isFile(v) ? null : `Plik nie istnieje: ${abs(v)}`);
  const dirExists = (v) => (isDir(v) ? null : `Katalog nie istnieje: ${abs(v)}`);

  // --- Projekt Mendix ---
  p.say('\n== Projekt Mendix ==');
  const mprs = findMprFiles(configDir);
  const projectFile = await p.text({
    id: 'projectFile',
    message: 'Plik projektu Mendix (.mpr)',
    default: mprs.length === 1 ? mprs[0] : undefined,
    validate: (v) =>
      v.toLowerCase().endsWith('.mpr') ? fileExists(v) : 'Podaj plik z rozszerzeniem .mpr.',
  });

  // --- App details ---
  p.say('\n== Dane aplikacji (App details) ==');
  const appName = await p.text({
    id: 'appName',
    message: 'Nazwa aplikacji',
    default: P.basename(projectFile, P.extname(projectFile)),
  });
  const appIdentifier = await p.text({
    id: 'appIdentifier',
    message: 'Identyfikator aplikacji (np. com.firma.aplikacja)',
    default: defaultIdentifier(appName),
    validate: (v) =>
      RE_IDENTIFIER.test(v)
        ? null
        : 'Format a.b[.c…]: segmenty zaczynają się od litery, dozwolone litery, cyfry i _.',
  });
  const bundleMain = await p.text({
    id: 'bundleNameMain',
    message: 'Nazwa wyświetlana',
    default: appName,
  });
  const bundleDev = await p.text({
    id: 'bundleNameDev',
    message: 'Nazwa wyświetlana wersji deweloperskiej',
    default: `${appName}Dev`,
  });

  // --- Build type / General ---
  p.say('\n== Wersja i środowisko (General) ==');
  const appVersion = await p.text({
    id: 'appVersion',
    message: 'Wersja aplikacji (X.Y.Z)',
    default: '1.0.0',
    validate: (v) => (RE_VERSION.test(v) ? null : 'Format X.Y.Z, np. 1.0.0.'),
  });
  const buildNumber = Number(
    await p.text({
      id: 'buildNumber',
      message: 'Numer builda (versionCode)',
      default: '1',
      validate: (v) =>
        /^[1-9]\d{0,9}$/.test(v) && Number(v) <= 2100000000 ? null : 'Liczba całkowita ≥ 1.',
    }),
  );
  const runtimeUrl = await p.text({
    id: 'runtimeUrl',
    message: 'Adres runtime Mendix',
    default: 'http://localhost:8080/',
    validate: (v) => {
      try {
        const u = new URL(v);
        return u.protocol === 'http:' || u.protocol === 'https:'
          ? null
          : 'Tylko http:// lub https://.';
      } catch {
        return 'Niepoprawny adres URL.';
      }
    },
  });
  const devices = await p.multiselect({
    id: 'deviceTarget',
    message: 'Urządzenia docelowe',
    choices: [
      { value: 'phone', label: 'Telefon' },
      { value: 'tablet', label: 'Tablet' },
    ],
    default: ['phone'],
  });
  const orientations = await p.multiselect({
    id: 'orientation',
    message: 'Orientacja ekranu',
    choices: [
      { value: 'portrait', label: 'Pionowa (portrait)' },
      { value: 'landscape', label: 'Pozioma (landscape)' },
    ],
    default: ['portrait'],
  });
  const hermesEnabled = await p.confirm({
    id: 'hermesEnabled',
    message: 'Włączyć Hermes?',
    default: true,
  });

  // --- Capabilities ---
  p.say('\n== Capabilities ==');
  const caps = await p.multiselect({
    id: 'capabilities',
    message: 'Włączone capabilities',
    choices: CAPABILITY_CHOICES,
    default: [],
  });
  const capabilities = {};
  for (const key of caps) {
    capabilities[key] = { ...structuredClone(DEFAULT_CAPABILITIES[key] ?? {}), enabled: true };
  }
  if (capabilities.deepLink) {
    capabilities.deepLink.value = await p.text({
      id: 'deepLinkScheme',
      message: 'Schemat deep linku (np. mojaapka)',
      validate: (v) => (/^[a-z][a-z0-9+.-]*$/.test(v) ? null : 'Małe litery, cyfry, + . -'),
    });
  }
  if (capabilities.maps) {
    capabilities.maps.value = await p.text({ id: 'mapsApiKey', message: 'Klucz Google Maps API' });
  }
  // jak Native Mobile Builder: push wymusza lokalne powiadomienia; Firebase wymaga google-services.json
  if (capabilities.pushNotifications && !capabilities.localNotifications) {
    capabilities.localNotifications = {
      ...structuredClone(DEFAULT_CAPABILITIES.localNotifications ?? {}),
      enabled: true,
    };
    p.say('Powiadomienia push włączają też powiadomienia lokalne (jak w Native Mobile Builder).');
  }
  let firebaseAndroid;
  if (capabilities.pushNotifications || capabilities.crashlytics || capabilities.firebaseAndroid) {
    firebaseAndroid = await p.text({
      id: 'firebaseAndroid',
      message: 'Plik google-services.json z konsoli Firebase (Android)',
      validate: fileExists,
    });
    capabilities.firebaseAndroid = {
      ...structuredClone(DEFAULT_CAPABILITIES.firebaseAndroid ?? {}),
      enabled: true,
    };
  }

  // --- Permissions ---
  p.say('\n== Uprawnienia (Permissions) ==');
  const chosenPerms = await p.multiselect({
    id: 'permissions',
    message: 'Opcjonalne uprawnienia Androida (INTERNET i SYSTEM_ALERT_WINDOW są zawsze)',
    choices: OPTIONAL_ANDROID_PERMISSIONS.map((x) => ({
      value: x.name,
      label: `${x.title} (${x.name})`,
    })),
    default: OPTIONAL_ANDROID_PERMISSIONS.map((x) => x.name),
  });
  const allPerms = chosenPerms.length === OPTIONAL_ANDROID_PERMISSIONS.length;
  const permissions = allPerms
    ? undefined
    : DEFAULT_PERMISSIONS.filter(
        (x) => x.platform !== 'android' || x.required || chosenPerms.includes(x.name),
      );

  // --- Assets ---
  p.say('\n== Ikona, ekran startowy, czcionki ==');
  const icon = await p.text({
    id: 'icon',
    message: 'Ikona aplikacji – PNG 1024×1024',
    optional: true,
    validate: fileExists,
  });
  const splash = await p.text({
    id: 'splash',
    message: 'Ekran startowy – PNG',
    optional: true,
    validate: fileExists,
  });
  const fontsRaw = await p.text({
    id: 'fonts',
    message: 'Czcionki .ttf/.otf (oddzielone średnikiem)',
    optional: true,
    validate: (v) => {
      for (const f of v
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)) {
        if (!/\.(ttf|otf)$/i.test(f)) return `Tylko .ttf/.otf: ${f}`;
        const e = fileExists(f);
        if (e) return e;
      }
      return null;
    },
  });

  // --- Signing ---
  p.say('\n== Podpis ==');
  const mode = await p.select({
    id: 'signingMode',
    message: 'Podpisywanie APK',
    choices: [
      {
        value: 'ask',
        label: 'Zapytaj przy budowaniu, jeśli brak haseł w MXNB_KEYSTORE_PASS / MXNB_KEY_PASS',
      },
      { value: 'sign', label: 'Zawsze podpisuj (wymaga haseł w zmiennych środowiskowych)' },
      { value: 'unsigned', label: 'Bez podpisu' },
    ],
    default: 'ask',
  });
  const signing = { mode };
  if (mode !== 'unsigned') {
    const keystore = await p.text({
      id: 'keystore',
      message: 'Plik keystore (.jks/.keystore)',
      optional: mode === 'ask',
      validate: fileExists,
    });
    if (keystore) {
      signing.keystore = keystore;
      signing.alias = await p.text({ id: 'alias', message: 'Alias klucza' });
    }
  }

  // --- Środowisko ---
  p.say('\n== Środowisko budowania ==');
  const workDir = await p.text({
    id: 'workDir',
    message: 'Katalog roboczy (krótka ścieżka)',
    default:
      platform === 'win32'
        ? P.join(homeDir, 'mxnb', appName.replace(/[^A-Za-z0-9_-]/g, '') || 'app')
        : `work/${appName.replace(/[^A-Za-z0-9_-]/g, '') || 'app'}`,
  });
  const javaMx = await p.text({
    id: 'javaHomeMxbuild',
    message: 'JDK dla MxBuild (JAVA_HOME, JDK 25)',
    optional: true,
    validate: dirExists,
  });
  const javaGradle = await p.text({
    id: 'javaHomeGradle',
    message: 'JDK dla Gradle (JAVA_HOME, JDK 17 lub 21)',
    optional: true,
    validate: dirExists,
  });

  const ARCH_LABELS = {
    'armeabi-v7a': 'armeabi-v7a – starsze telefony 32-bitowe',
    'arm64-v8a': 'arm64-v8a – telefony z ostatnich lat',
    x86: 'x86 – stare emulatory',
    x86_64: 'x86_64 – emulator na komputerze',
  };
  const architectures = await p.multiselect({
    id: 'architectures',
    message:
      'Architektury w APK (mniej = szybszy build i mniejszy plik; telefony z ostatnich lat: arm64-v8a, emulator: x86_64)',
    choices: ARCHITECTURES.map((a) => ({ value: a, label: ARCH_LABELS[a] })),
    default: [...ARCHITECTURES],
    validate: (v) => (v.length ? null : 'Wybierz co najmniej jedną architekturę.'),
  });

  const config = {};
  if (existsSync(SCHEMA_PATH) && P === path) {
    const rel = path.relative(configDir, SCHEMA_PATH).split(path.sep).join('/');
    if (!path.isAbsolute(rel)) config.$schema = rel;
  }
  Object.assign(config, {
    configVersion: 1,
    mendix: { projectFile },
    ...(javaMx || javaGradle
      ? {
          javaHome: {
            ...(javaMx && { mxbuild: javaMx }),
            ...(javaGradle && { gradle: javaGradle }),
          },
        }
      : {}),
    workDir,
    // wszystkie cztery = domyślne (pole pomijane, jak w Native Mobile Builder)
    ...(architectures.length < ARCHITECTURES.length && {
      architectures: ARCHITECTURES.filter((a) => architectures.includes(a)),
    }),
    app: {
      appName,
      appIdentifier,
      bundleName: { main: bundleMain, dev: bundleDev },
      appVersion,
      buildNumber,
      runtimeUrl,
      deviceTarget: { phone: devices.includes('phone'), tablet: devices.includes('tablet') },
      orientation: {
        portrait: orientations.includes('portrait'),
        landscape: orientations.includes('landscape'),
      },
      hermesEnabled,
      cookieEncryptionEnabled: false,
      ...(permissions && { permissions }),
      ...(caps.length && { capabilities }),
    },
    assets: {
      ...(icon && { icon }),
      ...(splash && { splash }),
      ...(firebaseAndroid && { firebaseAndroid }),
      fonts: fontsRaw
        ? fontsRaw
            .split(';')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    },
    signing,
  });
  return config;
}

/**
 * Polecenie `mxnb init`.
 * @param {{configPath: string, prompter: import('./prompter.js').Prompter, stdout: {write(s: string): void}, stderr: {write(s: string): void}, platform?: NodeJS.Platform}} opts
 * @returns {Promise<number>} kod wyjścia
 */
export async function initCommand({
  configPath,
  prompter,
  stdout,
  stderr,
  platform = process.platform,
}) {
  const file = path.resolve(configPath);
  const configDir = path.dirname(file);
  if (existsSync(file)) {
    const overwrite = await prompter.confirm({
      id: 'overwrite',
      message: `Plik ${file} istnieje. Nadpisać?`,
      default: false,
    });
    if (!overwrite) {
      stdout.write('Przerwano – plik nie został zmieniony.\n');
      return 1;
    }
  }
  const raw = await runInitWizard(prompter, { configDir, platform });
  const { errors, warnings } = validateConfig(raw, { configDir, platform });
  if (errors.length) {
    stderr.write(
      `Błąd: konfiguracja niepoprawna, plik nie został zapisany:\n${errors.map((e) => `  - ${e.path}: ${e.message}`).join('\n')}\n`,
    );
    return 1;
  }
  await mkdir(configDir, { recursive: true });
  await writeFile(file, JSON.stringify(raw, null, 2) + '\n', 'utf8');
  for (const w of warnings) stdout.write(`Ostrzeżenie: ${w.path}: ${w.message}\n`);
  stdout.write(`\nZapisano ${file}\nNastępny krok: mxnb run --config "${file}"\n`);
  return 0;
}
