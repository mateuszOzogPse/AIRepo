/**
 * Numer builda (T2.7): pamięć ostatniego zbudowanego `buildNumber` (versionCode) per `appIdentifier`,
 * `--bump` (zwiększenie i zapis do build-config.json), ostrzeżenie przy numerze ≤ poprzedniemu
 * (`--strict-version` → błąd). Google Play odrzuca APK/AAB z versionCode, który już był wgrany.
 *
 * Pamięć: `%LOCALAPPDATA%\mxnb\build-numbers.json` (Windows), `$XDG_STATE_HOME/mxnb` lub `~/.local/state/mxnb`
 * (inne systemy); `MXNB_STATE_DIR` nadpisuje katalog. To pamięć tej stacji – inne komputery jej nie widzą.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const HISTORY_FILE = 'build-numbers.json';
export const MAX_BUILD_NUMBER = 2100000000;

/** Błąd numeru builda (`--strict-version`, `--bump` z `--from`, przekroczenie zakresu). */
export class BuildNumberError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BuildNumberError';
  }
}

/** Katalog danych narzędzia (pamięć numerów). */
export function defaultStateDir({ platform = process.platform, env = process.env } = {}) {
  if (env.MXNB_STATE_DIR) return env.MXNB_STATE_DIR;
  if (platform === 'win32') {
    return path.win32.join(
      env.LOCALAPPDATA ?? path.win32.join(os.homedir(), 'AppData', 'Local'),
      'mxnb',
    );
  }
  return path.posix.join(
    env.XDG_STATE_HOME ?? path.posix.join(os.homedir(), '.local', 'state'),
    'mxnb',
  );
}

/** Odczyt pamięci; brak/uszkodzony plik → pusta (uszkodzenie nie może blokować buildu). */
export async function readHistory(stateDir) {
  try {
    const data = JSON.parse(await readFile(path.join(stateDir, HISTORY_FILE), 'utf8'));
    return data && typeof data.apps === 'object' ? data : { version: 1, apps: {} };
  } catch {
    return { version: 1, apps: {} };
  }
}

async function writeHistory(stateDir, history) {
  await mkdir(stateDir, { recursive: true });
  const file = path.join(stateDir, HISTORY_FILE);
  await writeFile(`${file}.tmp`, JSON.stringify(history, null, 2) + '\n', 'utf8');
  await rename(`${file}.tmp`, file);
}

/**
 * Sprawdza numer względem pamięci.
 * @returns {{ok: boolean, last?: {buildNumber: number, appVersion: string, builtAt: string}, message?: string}}
 */
export function checkBuildNumber(history, { appIdentifier, buildNumber }) {
  const last = history.apps?.[appIdentifier];
  if (!last || buildNumber > last.buildNumber) return { ok: true, last };
  return {
    ok: false,
    last,
    message:
      `numer builda ${buildNumber} nie jest większy od ostatnio zbudowanego (${last.buildNumber}, wersja ` +
      `${last.appVersion}, ${last.builtAt.slice(0, 10)}) dla ${appIdentifier}. Google Play odrzuci plik z ` +
      `versionCode, który już był wgrany. Użyj --bump albo zwiększ app.buildNumber w build-config.json.`,
  };
}

/** Następny numer: większy i od bieżącego, i od ostatnio zbudowanego. */
export function nextBuildNumber(current, last) {
  const n = Math.max(current, last?.buildNumber ?? 0) + 1;
  if (n > MAX_BUILD_NUMBER)
    throw new BuildNumberError(`numer builda przekroczyłby maksimum ${MAX_BUILD_NUMBER}.`);
  return n;
}

/**
 * Zapisuje nowy `app.buildNumber` w pliku konfiguracji. Zamienia tylko liczbę (formatowanie, końce linii
 * i kolejność pól zostają); gdy nie da się jednoznacznie znaleźć pola – zapis całego JSON.
 */
export async function writeBuildNumber(configFile, value) {
  const text = await readFile(configFile, 'utf8');
  const re = /("buildNumber"\s*:\s*)(\d+)/g;
  const matches = [...text.matchAll(re)];
  let out;
  if (matches.length === 1) {
    out = text.replace(re, `$1${value}`);
  } else {
    const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
    const raw = JSON.parse(text.replace(/^\uFEFF/, ''));
    raw.app = { ...raw.app, buildNumber: value };
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    out = bom + JSON.stringify(raw, null, 2).replace(/\n/g, eol) + eol;
  }
  await writeFile(`${configFile}.tmp`, out, 'utf8');
  await rename(`${configFile}.tmp`, configFile);
}

/** Zapamiętuje udany build (numer w pamięci nigdy nie maleje). */
export async function recordBuild(
  stateDir,
  { appIdentifier, buildNumber, appVersion },
  now = new Date(),
) {
  const history = await readHistory(stateDir);
  const prev = history.apps[appIdentifier];
  history.version = 1;
  history.apps[appIdentifier] =
    prev && prev.buildNumber > buildNumber
      ? { ...prev, lastBuiltNumber: buildNumber, lastBuiltAt: now.toISOString() }
      : { buildNumber, appVersion, builtAt: now.toISOString() };
  await writeHistory(stateDir, history);
}

/**
 * Przygotowanie numeru przed buildem: `--bump`, potem kontrola.
 * @param {{config: object, configFile: string, bump?: boolean, strict?: boolean, from?: string,
 *   stateDir: string, log: {info: Function, warn: Function}}} opts
 * @returns {Promise<{buildNumber: number, bumped: boolean}>}
 */
export async function prepareBuildNumber({
  config,
  configFile,
  bump,
  strict,
  from,
  stateDir,
  log,
}) {
  const { appIdentifier } = config.app;
  const history = await readHistory(stateDir);
  let bumped = false;
  if (bump) {
    if (from) {
      throw new BuildNumberError(
        '--bump wymaga pełnego buildu (numer trafia do projektu natywnego w kroku configure) – uruchom bez --from.',
      );
    }
    const prev = config.app.buildNumber;
    const next = nextBuildNumber(prev, history.apps[appIdentifier]);
    await writeBuildNumber(configFile, next);
    config.app.buildNumber = next;
    bumped = true;
    log.info(`Numer builda: ${prev} → ${next} (zapisano w ${configFile}).`);
  }
  const res = checkBuildNumber(history, { appIdentifier, buildNumber: config.app.buildNumber });
  if (!res.ok) {
    if (strict) throw new BuildNumberError(`${res.message} (--strict-version)`);
    log.warn(res.message);
  }
  return { buildNumber: config.app.buildNumber, bumped };
}
