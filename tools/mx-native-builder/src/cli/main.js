import { parseArgs } from 'node:util';
import { toolVersion } from '../core/version.js';

/** Opis poleceń – źródło dla --help i routingu. */
export const COMMANDS = {
  init: {
    summary: 'Kreator: tworzy build-config.json (pytania jak w Native Mobile Builder).',
    usage: 'mxnb init [--config <plik>]',
  },
  run: {
    summary: 'Buduje aplikację: projekt natywny → APK (opcjonalnie podpis).',
    usage: 'mxnb run [--config <plik>] [--from <krok>] [--dry-run] [--clean]',
  },
};

const GLOBAL_OPTIONS = {
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  config: { type: 'string', short: 'c' },
  from: { type: 'string' },
  'dry-run': { type: 'boolean' },
  clean: { type: 'boolean' },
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
 * @param {{stdout?: {write(s: string): void}, stderr?: {write(s: string): void}}} io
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
