import { parseArgs } from 'node:util';
import { toolVersion } from '../core/version.js';
import { DEFAULT_CONFIG_FILE } from '../config/config.js';
import { initCommand } from './init.js';
import { runCommand } from './run.js';
import { createReadlinePrompter, PromptAbortedError } from './prompter.js';

/** Opis poleceń – źródło dla --help i routingu. */
export const COMMANDS = {
  init: {
    summary: 'Kreator: tworzy build-config.json (pytania jak w Native Mobile Builder).',
    usage: 'mxnb init [--config <plik>]',
  },
  run: {
    summary: 'Buduje aplikację: projekt natywny → APK (opcjonalnie podpis).',
    usage:
      'mxnb run [--config <plik>] [--from <krok>] [--dry-run] [--clean] [--sign | --unsigned] [--aab] [--debug] [--arch <lista>] [--bump] [--strict-version]',
  },
};

const GLOBAL_OPTIONS = {
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  config: { type: 'string', short: 'c' },
  from: { type: 'string' },
  'dry-run': { type: 'boolean' },
  clean: { type: 'boolean' },
  sign: { type: 'boolean' },
  unsigned: { type: 'boolean' },
  aab: { type: 'boolean' },
  debug: { type: 'boolean' },
  arch: { type: 'string' },
  bump: { type: 'boolean' },
  'strict-version': { type: 'boolean' },
};

export function helpText() {
  const names = Object.keys(COMMANDS);
  const width = Math.max(...names.map((n) => n.length));
  const lines = [
    `mxnb ${toolVersion()} – mx-native-builder (Mendix → projekt natywny → APK Android)`,
    '',
    'Użycie: mxnb <polecenie> [opcje]',
    '',
    'Polecenia:',
    ...names.map((n) => `  ${n.padEnd(width)}  ${COMMANDS[n].summary}`),
    '',
    'Opcje:',
    '  -c, --config <plik>  Plik konfiguracji (domyślnie build-config.json)',
    '      --from <krok>    Wznów od wskazanego kroku',
    '      --dry-run        Pokaż kroki bez ich wykonywania',
    '      --clean          Zacznij od czystego katalogu roboczego',
    '      --sign           Podpisz (nadpisuje signing.mode; hasła z MXNB_KEYSTORE_PASS / MXNB_KEY_PASS)',
    '      --unsigned       Nie podpisuj (nadpisuje signing.mode)',
    '      --aab            Zbuduj także Android App Bundle (.aab) – nadpisuje „aab” w konfiguracji',
    '      --debug          Zbuduj także debug.apk (łączy się z runtime po http://) – nadpisuje „debugApk”',
    '      --arch <lista>   Architektury, np. arm64-v8a albo arm64-v8a,x86_64 – nadpisuje „architectures”',
    '      --bump           Zwiększ app.buildNumber (i zapisz w konfiguracji) przed buildem',
    '      --strict-version Błąd zamiast ostrzeżenia, gdy numer builda ≤ ostatnio zbudowanego',
    '  -h, --help           Pomoc',
    '  -v, --version        Wersja narzędzia',
    '',
    'Pomoc dla polecenia: mxnb <polecenie> --help',
  ];
  return lines.join('\n') + '\n';
}

/**
 * Punkt wejścia CLI.
 * @param {string[]} argv argumenty bez `node` i ścieżki skryptu
 * @param {{stdout?: {write(s: string): void}, stderr?: {write(s: string): void}, stdin?: NodeJS.ReadableStream, prompter?: import('./prompter.js').Prompter}} io
 * @returns {Promise<number>} kod wyjścia
 */
export async function main(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: GLOBAL_OPTIONS,
      allowPositionals: true,
      strict: true,
    });
  } catch (err) {
    stderr.write(`Błąd: ${translateParseError(err)}\nUżyj: mxnb --help\n`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;

  if (values.version && !command) {
    stdout.write(`${toolVersion()}\n`);
    return 0;
  }
  if (!command) {
    (values.help ? stdout : stderr).write(helpText());
    return values.help ? 0 : 2;
  }
  const spec = COMMANDS[command];
  if (!spec) {
    stderr.write(`Błąd: nieznane polecenie „${command}”.\nUżyj: mxnb --help\n`);
    return 2;
  }
  if (rest.length > 0) {
    stderr.write(`Błąd: nadmiarowe argumenty: ${rest.join(' ')}\n`);
    return 2;
  }
  if (values.help) {
    stdout.write(`${spec.usage}\n\n${spec.summary}\n`);
    return 0;
  }
  const configPath = values.config ?? DEFAULT_CONFIG_FILE;
  if (command === 'init') {
    const prompter =
      io.prompter ?? createReadlinePrompter({ input: io.stdin ?? process.stdin, output: stdout });
    try {
      return await initCommand({ configPath, prompter, stdout, stderr });
    } catch (err) {
      if (err instanceof PromptAbortedError) {
        stderr.write(`\n${err.message}\n`);
        return 1;
      }
      throw err;
    } finally {
      prompter.close();
    }
  }
  if (command === 'run') {
    if (values.sign && values.unsigned) {
      stderr.write('Błąd: opcji --sign i --unsigned nie można używać razem.\n');
      return 2;
    }
    const stdin = io.stdin ?? process.stdin;
    const interactive =
      io.interactive ?? Boolean(stdin.isTTY && (io.stdout ? false : process.stdout.isTTY));
    let prompter;
    const getPrompter = () =>
      (prompter ??= io.prompter ?? createReadlinePrompter({ input: stdin, output: stdout }));
    const ac = new AbortController();
    const onSigint = () => {
      stderr.write('\nPrzerywanie…\n');
      ac.abort();
    };
    process.once('SIGINT', onSigint);
    try {
      return await runCommand({
        configPath,
        from: values.from,
        dryRun: values['dry-run'],
        clean: values.clean,
        signingMode: values.sign ? 'sign' : values.unsigned ? 'unsigned' : undefined,
        aab: values.aab,
        debug: values.debug,
        arch: values.arch,
        bump: values.bump,
        strictVersion: values['strict-version'],
        interactive,
        getPrompter,
        stdout,
        stderr,
        deps: io.deps,
        signal: ac.signal,
      });
    } catch (err) {
      if (err instanceof PromptAbortedError) {
        stderr.write(`\n${err.message}\n`);
        return 1;
      }
      throw err;
    } finally {
      process.off('SIGINT', onSigint);
      prompter?.close();
    }
  }
  stderr.write(`Polecenie „${command}” nie jest jeszcze zaimplementowane.\n`);
  return 1;
}

function translateParseError(err) {
  const m = /Unknown option '([^']+)'/.exec(err.message);
  if (m) return `nieznana opcja ${m[1]}`;
  const v = /Option '([^']+)' argument missing/.exec(err.message);
  if (v) return `opcja ${/--[\w-]+/.exec(v[1])?.[0] ?? v[1]} wymaga wartości`;
  return err.message;
}
