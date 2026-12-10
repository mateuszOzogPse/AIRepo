import Ajv from 'ajv';
import { readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

export const SCHEMA = readJson('./build-config.schema.json');
export const DEFAULT_PERMISSIONS = readJson('../../resources/defaults/permissions.json');
export const DEFAULT_CAPABILITIES = readJson('../../resources/defaults/capabilities.json');
export const DEFAULT_CONFIG_FILE = 'build-config.json';

const ajv = new Ajv({ allErrors: true, useDefaults: true, strict: false });
const validateSchema = ajv.compile(SCHEMA);

/** Błąd konfiguracji – zawiera listę problemów `{path, message}`. */
export class ConfigError extends Error {
  constructor(file, errors, warnings = []) {
    const lines = errors.map((e) => `  - ${e.path ? `${e.path}: ` : ''}${e.message}`);
    super(`Niepoprawna konfiguracja ${file}:\n${lines.join('\n')}`);
    this.name = 'ConfigError';
    this.file = file;
    this.errors = errors;
    this.warnings = warnings;
  }
}

const TYPE_NAMES = {
  string: 'tekst',
  integer: 'liczba całkowita',
  number: 'liczba',
  boolean: 'true lub false',
  object: 'obiekt { … }',
  array: 'lista [ … ]',
};

const PATTERN_MESSAGES = [
  [
    /^app\.appIdentifier$/,
    (v) =>
      `niepoprawny identyfikator „${v}” – oczekiwany format a.b[.c…], np. com.firma.aplikacja (każdy segment zaczyna się od litery; dozwolone litery, cyfry i _)`,
  ],
  [/^app\.appVersion$/, (v) => `niepoprawna wersja „${v}” – oczekiwany format X.Y.Z, np. 1.0.0`],
  [/^mendix\.projectFile$/, (v) => `oczekiwano pliku projektu .mpr, podano „${v}”`],
  [
    /^templateVersion$/,
    (v) => `niepoprawna wersja szablonu „${v}” – oczekiwany tag vX.Y.Z, np. v21.0.1`,
  ],
  [/^assets\.fonts\[\d+\]$/, (v) => `dozwolone tylko pliki .ttf lub .otf, podano „${v}”`],
];

/** `/app/permissions/0/name` → `app.permissions[0].name` */
export function toFieldPath(pointer, extra) {
  const parts = pointer
    .split('/')
    .slice(1)
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (extra !== undefined) parts.push(extra);
  return parts.reduce((acc, p) => (/^\d+$/.test(p) ? `${acc}[${p}]` : acc ? `${acc}.${p}` : p), '');
}

function translate(err) {
  const p = err.params;
  switch (err.keyword) {
    case 'required':
      return { path: toFieldPath(err.instancePath, p.missingProperty), message: 'pole wymagane' };
    case 'additionalProperties':
      return {
        path: toFieldPath(err.instancePath, p.additionalProperty),
        message: 'nieznane pole (literówka?)',
      };
    case 'type':
      return {
        path: toFieldPath(err.instancePath),
        message: `oczekiwano: ${TYPE_NAMES[p.type] ?? p.type}`,
      };
    case 'enum':
      return {
        path: toFieldPath(err.instancePath),
        message: `dozwolone wartości: ${p.allowedValues.join(', ')}`,
      };
    case 'const':
      return {
        path: toFieldPath(err.instancePath),
        message: `dozwolona wartość: ${p.allowedValue}`,
      };
    case 'minLength':
      return { path: toFieldPath(err.instancePath), message: 'wartość nie może być pusta' };
    case 'minimum':
      return { path: toFieldPath(err.instancePath), message: `wartość musi być ≥ ${p.limit}` };
    case 'maximum':
      return { path: toFieldPath(err.instancePath), message: `wartość musi być ≤ ${p.limit}` };
    case 'minItems':
      return {
        path: toFieldPath(err.instancePath),
        message: `lista musi mieć co najmniej ${p.limit} ${p.limit === 1 ? 'element' : 'elementy'}`,
      };
    case 'uniqueItems':
      return {
        path: toFieldPath(err.instancePath),
        message: `wartości nie mogą się powtarzać (pozycje ${p.j + 1} i ${p.i + 1})`,
      };
    case 'pattern': {
      const fp = toFieldPath(err.instancePath);
      const custom = PATTERN_MESSAGES.find(([re]) => re.test(fp));
      return {
        path: fp,
        message: custom ? custom[1](err.data) : `niepoprawny format „${err.data}”`,
      };
    }
    default:
      return { path: toFieldPath(err.instancePath), message: err.message };
  }
}

function sanitizeDirName(name) {
  return String(name).replace(/[^A-Za-z0-9_-]/g, '') || 'app';
}

/**
 * Walidacja i uzupełnienie konfiguracji.
 * @param {unknown} raw  odczytany JSON
 * @param {{
 *   configDir: string,
 *   platform?: NodeJS.Platform,
 *   fs?: {isFile(p: string): boolean, isDir(p: string): boolean},
 *   homeDir?: string,  katalog domowy (domyślny workDir na Windows: <homeDir>\\mxnb\\<appName>)
 * }} opts
 * @returns {{config: object|null, errors: {path: string, message: string}[], warnings: {path: string, message: string}[]}}
 */
export function validateConfig(
  raw,
  { configDir, platform = process.platform, fs = realFs, homeDir = os.homedir() } = {},
) {
  const errors = [];
  const warnings = [];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      config: null,
      errors: [{ path: '', message: 'oczekiwano obiektu JSON { … }' }],
      warnings,
    };
  }
  const config = structuredClone(raw);
  if (!validateSchema(config)) {
    for (const e of validateSchema.errors)
      errors.push(translate({ ...e, data: dataAt(config, e.instancePath) }));
    return { config: null, errors: dedupe(errors), warnings };
  }

  const P = platform === 'win32' ? path.win32 : path.posix;
  const resolve = (p) => P.resolve(configDir, p);
  const app = config.app;

  // --- app ---
  app.bundleName = {
    main: app.bundleName?.main ?? app.appName,
    dev: app.bundleName?.dev ?? `${app.appName}Dev`,
  };
  let url;
  try {
    url = new URL(app.runtimeUrl);
  } catch {
    errors.push({ path: 'app.runtimeUrl', message: `niepoprawny adres URL „${app.runtimeUrl}”` });
  }
  if (url) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      errors.push({
        path: 'app.runtimeUrl',
        message: 'dozwolone tylko adresy http:// lub https://',
      });
    } else if (url.protocol === 'http:') {
      warnings.push({
        path: 'app.runtimeUrl',
        message: `adres bez https (${app.runtimeUrl}) – Android domyślnie blokuje ruch nieszyfrowany: połączy się tylko wersja debug (debugApk: true albo --debug), wersja release (release-*.apk/.aab) nie`,
      });
    }
  }
  if (!app.deviceTarget.phone && !app.deviceTarget.tablet) {
    errors.push({
      path: 'app.deviceTarget',
      message: 'wybierz co najmniej jedno: phone lub tablet',
    });
  }
  if (!app.orientation.portrait && !app.orientation.landscape) {
    errors.push({
      path: 'app.orientation',
      message: 'wybierz co najmniej jedną: portrait lub landscape',
    });
  }
  app.permissions = app.permissions ?? structuredClone(DEFAULT_PERMISSIONS);
  const caps = structuredClone(DEFAULT_CAPABILITIES);
  for (const [k, v] of Object.entries(app.capabilities ?? {}))
    caps[k] = { ...(caps[k] ?? {}), ...v };
  app.capabilities = caps;

  // --- ścieżki ---
  const checkFile = (field, value, kind = 'file') => {
    if (value === undefined) return undefined;
    const abs = resolve(value);
    const ok = kind === 'dir' ? fs.isDir(abs) : fs.isFile(abs);
    if (!ok) {
      errors.push({
        path: field,
        message: `${kind === 'dir' ? 'katalog' : 'plik'} nie istnieje: ${abs}`,
      });
    }
    return abs;
  };

  config.mendix.projectFile = checkFile('mendix.projectFile', config.mendix.projectFile);
  config.mendix.mxbuild = checkFile('mendix.mxbuild', config.mendix.mxbuild);
  config.javaHome.mxbuild = checkFile('javaHome.mxbuild', config.javaHome.mxbuild, 'dir');
  config.javaHome.gradle = checkFile('javaHome.gradle', config.javaHome.gradle, 'dir');
  config.androidHome = checkFile('androidHome', config.androidHome, 'dir');
  config.outputDir = resolve(config.outputDir);
  config.workDir = config.workDir
    ? resolve(config.workDir)
    : platform === 'win32'
      ? P.join(homeDir, 'mxnb', sanitizeDirName(app.appName))
      : resolve(P.join('work', sanitizeDirName(app.appName)));

  const a = config.assets;
  if (a.icon && a.iconsDir) {
    errors.push({ path: 'assets', message: 'podaj „icon” albo „iconsDir”, nie oba naraz' });
  }
  if (a.splash && a.splashDir) {
    errors.push({ path: 'assets', message: 'podaj „splash” albo „splashDir”, nie oba naraz' });
  }
  a.icon = checkFile('assets.icon', a.icon);
  a.iconsDir = checkFile('assets.iconsDir', a.iconsDir, 'dir');
  a.splash = checkFile('assets.splash', a.splash);
  a.splashDir = checkFile('assets.splashDir', a.splashDir, 'dir');
  a.fonts = a.fonts.map((f, i) => checkFile(`assets.fonts[${i}]`, f));
  checkFirebase(app, a, { checkFile, fs, errors, warnings });

  // --- podpis ---
  const s = config.signing;
  if (s.mode === 'sign') {
    if (!s.keystore)
      errors.push({ path: 'signing.keystore', message: 'wymagane przy signing.mode = sign' });
    if (!s.alias)
      errors.push({ path: 'signing.alias', message: 'wymagane przy signing.mode = sign' });
  }
  if (s.mode !== 'unsigned') s.keystore = checkFile('signing.keystore', s.keystore);
  else if (s.keystore) s.keystore = resolve(s.keystore);
  if (s.mode === 'ask' && s.keystore && !s.alias) {
    errors.push({ path: 'signing.alias', message: 'podano keystore bez aliasu klucza' });
  }

  for (const k of Object.keys(config)) if (config[k] === undefined) delete config[k];
  return { config: errors.length ? null : config, errors, warnings };
}

/**
 * Firebase (Android) jak w Native Mobile Builder: wgrany `google-services.json` → `firebaseAndroid` włączone;
 * push wymusza lokalne powiadomienia (w builderze przełącznik zablokowany na On); push / Crashlytics bez pliku → błąd;
 * plik bez klienta dla `appIdentifier` → błąd (Gradle: „No matching client found for package name”).
 */
function checkFirebase(app, a, { checkFile, fs, errors, warnings }) {
  const caps = app.capabilities;
  if (caps.pushNotifications?.enabled && !caps.localNotifications?.enabled) {
    caps.localNotifications = { ...(caps.localNotifications ?? {}), enabled: true };
    warnings.push({
      path: 'app.capabilities.localNotifications',
      message:
        'włączone automatycznie – wymagane przez pushNotifications (jak w Native Mobile Builder)',
    });
  }
  const needs = ['pushNotifications', 'crashlytics', 'firebaseAndroid'].filter(
    (k) => caps[k]?.enabled,
  );
  if (!a.firebaseAndroid) {
    if (needs.length) {
      errors.push({
        path: 'assets.firebaseAndroid',
        message: `wymagany plik google-services.json z konsoli Firebase (włączone: ${needs.join(', ')})`,
      });
    }
    return;
  }
  a.firebaseAndroid = checkFile('assets.firebaseAndroid', a.firebaseAndroid);
  caps.firebaseAndroid = { ...(caps.firebaseAndroid ?? {}), enabled: true };
  if (!fs.isFile(a.firebaseAndroid) || !fs.readText) return;
  let json;
  try {
    json = JSON.parse(fs.readText(a.firebaseAndroid).replace(/^\uFEFF/, ''));
  } catch (err) {
    errors.push({ path: 'assets.firebaseAndroid', message: `niepoprawny JSON: ${err.message}` });
    return;
  }
  const names = (json?.client ?? [])
    .map((c) => c?.client_info?.android_client_info?.package_name)
    .filter(Boolean);
  if (!names.includes(app.appIdentifier)) {
    errors.push({
      path: 'assets.firebaseAndroid',
      message: `brak aplikacji „${app.appIdentifier}” w google-services.json (są: ${names.join(', ') || 'brak'}) – dodaj ją w konsoli Firebase i pobierz plik ponownie`,
    });
  }
}

const realFs = {
  readText: (p) => readFileSync(p, 'utf8'),
  isFile: (p) => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false,
  isDir: (p) => statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false,
};

function dataAt(obj, pointer) {
  return toFieldPath(pointer)
    ? pointer
        .split('/')
        .slice(1)
        .reduce((o, k) => (o == null ? o : o[k]), obj)
    : obj;
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((e) => {
    const key = `${e.path}|${e.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Wczytuje i waliduje plik konfiguracji. Błędy → `ConfigError`.
 * @returns {Promise<{config: object, warnings: {path: string, message: string}[], file: string}>}
 */
export async function loadConfig(file = DEFAULT_CONFIG_FILE, opts = {}) {
  const abs = path.resolve(file);
  let text;
  try {
    text = await readFile(abs, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new ConfigError(abs, [
        { path: '', message: 'plik nie istnieje – utwórz go poleceniem „mxnb init”' },
      ]);
    }
    throw err;
  }
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new ConfigError(abs, [{ path: '', message: `niepoprawny JSON: ${err.message}` }]);
  }
  const { config, errors, warnings } = validateConfig(raw, {
    configDir: path.dirname(abs),
    ...opts,
  });
  if (errors.length) throw new ConfigError(abs, errors, warnings);
  return { config, warnings, file: abs };
}
