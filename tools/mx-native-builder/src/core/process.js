import crossSpawn from 'cross-spawn';
import { spawn as nodeSpawn } from 'node:child_process';
import { SecretMasker } from './logger.js';

const IS_WINDOWS = process.platform === 'win32';
const DEFAULT_TAIL = 50;

/** Błąd uruchomienia procesu. Komunikat nie zawiera sekretów. */
export class ProcessError extends Error {
  constructor(message, { command, code, signal, tail, timedOut = false, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ProcessError';
    this.command = command;
    this.code = code;
    this.signal = signal;
    this.tail = tail ?? [];
    this.timedOut = timedOut;
  }
}

/** Polecenie w postaci do wyświetlenia (argumenty ze spacjami w cudzysłowach). */
export function formatCommand(command, args = []) {
  return [command, ...args]
    .map((a) => (a === '' || /[\s"]/.test(a) ? `"${String(a).replace(/"/g, '\\"')}"` : a))
    .join(' ');
}

/**
 * Łączy środowisko bazowe z nadpisaniami. Na Windows nazwy zmiennych nie rozróżniają
 * wielkości liter (`Path` = `PATH`) – nadpisanie usuwa wszystkie warianty nazwy.
 * Wartość `undefined`/`null` usuwa zmienną.
 */
export function mergeEnv(base, overrides = {}, { windows = IS_WINDOWS } = {}) {
  const env = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (windows) {
      for (const k of Object.keys(env)) if (k.toLowerCase() === key.toLowerCase()) delete env[k];
    } else {
      delete env[key];
    }
    if (value !== undefined && value !== null) env[key] = String(value);
  }
  return env;
}

/** Zabija proces razem z procesami potomnymi (np. Gradle → java). */
export function killTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (IS_WINDOWS) {
    nodeSpawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    }).on('error', () => child.kill());
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL'); // grupa procesów (spawn z detached: true)
    } catch {
      child.kill('SIGKILL');
    }
  }
}

/**
 * Uruchamia proces i strumieniuje wyjście do loggera (linia po linii, z maskowaniem sekretów).
 * Obsługuje `.exe`, `.bat`, `.cmd` na Windows (przez cmd.exe z poprawnym escapowaniem)
 * i ścieżki ze spacjami.
 *
 * @param {string} command
 * @param {string[]} [args]
 * @param {{
 *   cwd?: string,
 *   env?: Record<string, string|undefined>,  nadpisania do process.env
 *   logger?: import('./logger.js').Logger,
 *   source?: string,              etykieta w logu (domyślnie nazwa programu)
 *   level?: 'debug'|'info',        poziom dla stdout procesu (stderr zawsze 'info')
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 *   capture?: boolean,            zwróć pełne (zamaskowane) stdout/stderr
 *   tailLines?: number,
 *   allowedExitCodes?: number[],
 *   displayArgs?: string[],       argumenty do pokazania w logu/błędzie zamiast `args`
 *   onLine?: (line: string, stream: 'stdout'|'stderr') => void,  każda linia wyjścia (zamaskowana)
 *   exitGraceMs?: number,         po zakończeniu procesu nie czekaj dłużej na zamknięcie stdout/stderr
 *                                 (procesy potomne – np. watchman, demon Gradle uruchamiane przez MxBuild –
 *                                 dziedziczą potoki i trzymają je otwarte)
 * }} [opts]
 * @returns {Promise<{code: number, stdout: string, stderr: string, tail: string[], durationMs: number}>}
 */
export function runProcess(command, args = [], opts = {}) {
  const {
    cwd,
    env,
    logger,
    source,
    level = 'info',
    timeoutMs,
    signal,
    capture = false,
    tailLines = DEFAULT_TAIL,
    allowedExitCodes = [0],
    displayArgs,
    onLine: onLineOpt,
    exitGraceMs,
  } = opts;
  const masker = logger?.masker ?? new SecretMasker();
  const shown = masker.mask(formatCommand(command, displayArgs ?? args));
  const label = source ?? command.split(/[\\/]/).pop();

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ProcessError(`Przerwano przed uruchomieniem: ${shown}`, { command: shown }));
      return;
    }
    logger?.debug(`> ${shown}${cwd ? `  (w ${cwd})` : ''}`, { source: label });
    const started = Date.now();
    const tail = [];
    const out = { stdout: [], stderr: [] };
    let timedOut = false;
    let aborted = false;
    let settled = false;

    let child;
    try {
      child = crossSpawn(command, args, {
        cwd,
        env: mergeEnv(process.env, env),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: !IS_WINDOWS,
      });
    } catch (err) {
      reject(
        new ProcessError(`Nie można uruchomić: ${shown}: ${err.message}`, {
          command: shown,
          cause: err,
        }),
      );
      return;
    }

    const makeSink = (stream, lvl) => {
      const onLine = (line) => {
        onLineOpt?.(line, stream);
        tail.push(line);
        if (tail.length > tailLines) tail.shift();
        if (capture) out[stream].push(line);
      };
      if (logger) return logger.lineSink({ source: label, level: lvl, onLine });
      // bez loggera: własne buforowanie linii z maskowaniem
      let buf = '';
      return {
        write: (chunk) => {
          buf += chunk.toString('utf8');
          const parts = buf.split(/\r?\n/);
          buf = parts.pop();
          parts.forEach((l) => onLine(masker.mask(l)));
        },
        end: () => buf && onLine(masker.mask(buf)),
      };
    };
    const so = makeSink('stdout', level);
    const se = makeSink('stderr', 'info');
    child.stdout.on('data', (c) => so.write(c));
    child.stderr.on('data', (c) => se.write(c));

    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          killTree(child);
        }, timeoutMs)
      : null;
    const onAbort = () => {
      aborted = true;
      killTree(child);
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    let graceTimer = null;
    if (exitGraceMs !== undefined) {
      child.on('exit', () => {
        graceTimer = setTimeout(() => {
          logger?.debug(
            `proces zakończony, potoki wyjścia nadal otwarte po ${exitGraceMs} ms (procesy potomne) – zamykam`,
            { source: label },
          );
          child.stdout?.destroy();
          child.stderr?.destroy();
        }, exitGraceMs);
      });
    }

    const finish = () => {
      if (timer) clearTimeout(timer);
      if (graceTimer) clearTimeout(graceTimer);
      signal?.removeEventListener('abort', onAbort);
    };

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      finish();
      const msg =
        err.code === 'ENOENT'
          ? `Nie znaleziono programu „${masker.mask(command)}”. Sprawdź instalację i ścieżkę (PATH).`
          : `Nie można uruchomić: ${shown}: ${masker.mask(err.message)}`;
      reject(new ProcessError(msg, { command: shown, cause: err }));
    });

    child.on('close', (code, sig) => {
      if (settled) return;
      settled = true;
      finish();
      so.end();
      se.end();
      const durationMs = Date.now() - started;
      const tailText = tail.length
        ? `\nOstatnie linie wyjścia (${tail.length}):\n${tail.join('\n')}`
        : '';
      if (timedOut) {
        reject(
          new ProcessError(
            `Przekroczono limit czasu (${Math.round(timeoutMs / 1000)} s): ${shown}${tailText}`,
            {
              command: shown,
              code,
              signal: sig,
              tail: [...tail],
              timedOut: true,
            },
          ),
        );
        return;
      }
      if (aborted) {
        reject(
          new ProcessError(`Przerwano: ${shown}`, {
            command: shown,
            code,
            signal: sig,
            tail: [...tail],
          }),
        );
        return;
      }
      if (code === null || !allowedExitCodes.includes(code)) {
        const why = code === null ? `sygnałem ${sig}` : `kodem ${code}`;
        reject(
          new ProcessError(`Polecenie zakończyło się ${why}: ${shown}${tailText}`, {
            command: shown,
            code,
            signal: sig,
            tail: [...tail],
          }),
        );
        return;
      }
      resolve({
        code,
        stdout: out.stdout.join('\n'),
        stderr: out.stderr.join('\n'),
        tail: [...tail],
        durationMs,
      });
    });
  });
}
