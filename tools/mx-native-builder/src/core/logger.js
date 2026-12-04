import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';

export const MASK = '***';
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Rejestr sekretów zastępowanych w tekście przez `***`. */
export class SecretMasker {
  #secrets = new Set();
  #regex = null;

  /** Rejestruje sekret (puste wartości są ignorowane). Rejestruje też warianty z escapowaniem JSON/URL. */
  add(secret) {
    if (secret === undefined || secret === null) return this;
    const s = String(secret);
    if (s.length === 0) return this;
    const variants = new Set([s, JSON.stringify(s).slice(1, -1), encodeURIComponent(s)]);
    for (const v of variants) this.#secrets.add(v);
    this.#regex = null;
    return this;
  }

  get size() {
    return this.#secrets.size;
  }

  /** Zastępuje wszystkie zarejestrowane sekrety w tekście. */
  mask(text) {
    if (text === undefined || text === null) return text;
    const str = String(text);
    if (this.#secrets.size === 0) return str;
    if (!this.#regex) {
      const sorted = [...this.#secrets].sort((a, b) => b.length - a.length).map(escapeRegExp);
      this.#regex = new RegExp(sorted.join('|'), 'g');
    }
    return str.replace(this.#regex, MASK);
  }
}

/**
 * Logger: konsola + plik `build.log`. Każdy tekst przechodzi przez maskowanie sekretów
 * przed zapisem gdziekolwiek.
 */
export class Logger {
  /**
   * @param {{
   *   masker?: SecretMasker,
   *   console?: {stdout: {write(s: string): void}, stderr: {write(s: string): void}} | null,
   *   logFile?: string,
   *   level?: keyof LEVELS,      próg dla konsoli (plik dostaje wszystko, także debug)
   *   now?: () => Date,
   * }} [opts]
   */
  constructor({ masker = new SecretMasker(), console: con, logFile, level = 'info', now } = {}) {
    this.masker = masker;
    this.console = con === undefined ? { stdout: process.stdout, stderr: process.stderr } : con;
    this.level = level;
    this.now = now ?? (() => new Date());
    this.logFile = logFile ? path.resolve(logFile) : null;
    this.fd = null;
    if (this.logFile) {
      mkdirSync(path.dirname(this.logFile), { recursive: true });
      this.fd = openSync(this.logFile, 'a');
    }
  }

  /** Rejestruje sekret do maskowania. */
  addSecret(secret) {
    this.masker.add(secret);
    return this;
  }

  mask(text) {
    return this.masker.mask(text);
  }

  debug(msg, meta) {
    this.log('debug', msg, meta);
  }
  info(msg, meta) {
    this.log('info', msg, meta);
  }
  warn(msg, meta) {
    this.log('warn', msg, meta);
  }
  error(msg, meta) {
    this.log('error', msg, meta);
  }

  /**
   * @param {'debug'|'info'|'warn'|'error'} level
   * @param {string} message
   * @param {{source?: string, console?: boolean}} [meta] source – np. id kroku lub nazwa procesu
   */
  log(level, message, meta = {}) {
    const text = this.mask(message instanceof Error ? message.message : String(message));
    const lines = text.split(/\r?\n/);
    if (this.fd !== null) {
      const ts = this.now().toISOString();
      const tag = `${level.toUpperCase().padEnd(5)}${meta.source ? ` [${this.mask(meta.source)}]` : ''}`;
      // kody kolorów ANSI (np. z toolkitu) nie trafiają do pliku
      // eslint-disable-next-line no-control-regex
      const plain = lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ''));
      writeSync(this.fd, plain.map((l) => `${ts} ${tag} ${l}\n`).join(''));
    }
    if (this.console && meta.console !== false && LEVELS[level] >= LEVELS[this.level]) {
      const prefix = level === 'error' ? 'Błąd: ' : level === 'warn' ? 'Ostrzeżenie: ' : '';
      const target =
        level === 'error' || level === 'warn' ? this.console.stderr : this.console.stdout;
      target.write(`${prefix}${text}\n`);
    }
  }

  /**
   * Zwraca „ujście” dla strumienia wyjścia procesu: dane są buforowane do końca linii
   * (sekret rozdzielony między porcje danych też zostanie zamaskowany), każda linia trafia do logu.
   * @param {{source?: string, level?: 'debug'|'info'|'warn'|'error', onLine?: (line: string) => void}} [opts]
   *   onLine dostaje linię już zamaskowaną
   */
  lineSink({ source, level = 'info', onLine } = {}) {
    const decoder = new StringDecoder('utf8');
    let buf = '';
    const emit = (line) => {
      const masked = this.mask(line);
      this.log(level, masked, { source });
      onLine?.(masked);
    };
    return {
      write: (chunk) => {
        buf += typeof chunk === 'string' ? chunk : decoder.write(chunk);
        const parts = buf.split(/\r?\n/);
        buf = parts.pop();
        for (const line of parts) emit(line);
      },
      end: () => {
        buf += decoder.end();
        if (buf.length > 0) emit(buf);
        buf = '';
      },
    };
  }

  close() {
    if (this.fd !== null) {
      closeSync(this.fd);
      this.fd = null;
    }
  }
}
