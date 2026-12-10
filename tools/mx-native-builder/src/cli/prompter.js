import readline from 'node:readline';

/** Użytkownik przerwał (Ctrl+C / koniec wejścia). */
export class PromptAbortedError extends Error {
  constructor() {
    super('Przerwano – brak odpowiedzi (koniec wejścia).');
    this.name = 'PromptAbortedError';
  }
}

/**
 * Interfejs pytań używany przez kreator. Każde pytanie ma `id` (pozwala na skryptowane odpowiedzi w testach).
 * @typedef {object} Prompter
 * @property {(q: {id: string, message: string, default?: string, validate?: (v: string) => string|null, optional?: boolean}) => Promise<string>} text
 * @property {(q: {id: string, message: string, default?: boolean}) => Promise<boolean>} confirm
 * @property {(q: {id: string, message: string, optional?: boolean}) => Promise<string>} password  bez echa w terminalu
 * @property {(q: {id: string, message: string, choices: {value: string, label: string}[], default?: string}) => Promise<string>} select
 * @property {(q: {id: string, message: string, choices: {value: string, label: string}[], default?: string[], validate?: (v: string[]) => string|null}) => Promise<string[]>} multiselect
 * @property {(text: string) => void} say
 * @property {() => void} close
 */

const YES = ['t', 'tak', 'y', 'yes'];
const NO = ['n', 'nie', 'no'];

/**
 * Prompter oparty na readline – działa w terminalu i z wejściem potokowym (linie są buforowane).
 * @returns {Prompter}
 */
export function createReadlinePrompter({ input = process.stdin, output = process.stdout } = {}) {
  const rl = readline.createInterface({
    input,
    output,
    terminal: Boolean(input.isTTY && output.isTTY),
  });
  const lines = rl[Symbol.asyncIterator]();
  const write = (s) => output.write(s);
  // wyciszenie echa przy wpisywaniu hasła (readline wypisuje znaki przez _writeToOutput)
  let muted = false;
  const origWrite = rl._writeToOutput?.bind(rl);
  if (origWrite) {
    rl._writeToOutput = (s) => {
      if (!muted) return origWrite(s);
      // przy przerysowaniu linii (konsola Windows) readline czyści ją i wypisuje „prompt + tekst” –
      // pytanie zostaje, wpisane znaki nie
      const prompt = rl.getPrompt();
      if (prompt && s.startsWith(prompt)) origWrite(prompt);
      if (/[\r\n]/.test(s)) origWrite('\n');
    };
  }

  async function readLine(prompt, { secret = false } = {}) {
    // prompt przez readline (nie output.write): przy odświeżaniu linii w terminalu (Windows – np. przy
    // poprawianiu tekstu) readline przerysowuje własny prompt; bez setPrompt byłby to domyślny „> ”
    // zamiast treści pytania.
    rl.setPrompt(prompt);
    rl.prompt();
    muted = secret;
    let res;
    try {
      res = await lines.next();
    } finally {
      muted = false;
    }
    const { value, done } = res;
    if (done) throw new PromptAbortedError();
    if (!input.isTTY) write('\n');
    return secret ? value : value.trim();
  }

  async function ask(prompt, parse, opts) {
    for (;;) {
      const answer = await readLine(prompt, opts);
      const res = parse(answer);
      if (res.error) write(`  ✗ ${res.error}\n`);
      else return res.value;
    }
  }

  return {
    say: (text) => write(`${text}\n`),
    async text({ message, default: def, validate, optional }) {
      const hint =
        def !== undefined && def !== '' ? ` [${def}]` : optional ? ' (Enter = pomiń)' : '';
      return ask(`${message}${hint}: `, (raw) => {
        const v = raw === '' ? (def ?? '') : raw;
        if (v === '' && !optional) return { error: 'Wartość wymagana.' };
        if (v === '' && optional) return { value: '' };
        const err = validate?.(v);
        return err ? { error: err } : { value: v };
      });
    },
    async confirm({ message, default: def = false }) {
      return ask(`${message} [${def ? 'T/n' : 't/N'}]: `, (raw) => {
        const v = raw.toLowerCase();
        if (v === '') return { value: def };
        if (YES.includes(v)) return { value: true };
        if (NO.includes(v)) return { value: false };
        return { error: 'Odpowiedz t (tak) lub n (nie).' };
      });
    },
    async password({ message, optional }) {
      return ask(
        `${message}: `,
        (raw) => (raw === '' && !optional ? { error: 'Wartość wymagana.' } : { value: raw }),
        { secret: true },
      );
    },
    async select({ message, choices, default: def }) {
      write(`${message}\n`);
      choices.forEach((c, i) =>
        write(`  ${i + 1}) ${c.label}${c.value === def ? ' (domyślnie)' : ''}\n`),
      );
      return ask('Wybierz numer: ', (raw) => {
        if (raw === '' && def !== undefined) return { value: def };
        const n = Number(raw);
        if (Number.isInteger(n) && n >= 1 && n <= choices.length)
          return { value: choices[n - 1].value };
        return { error: `Podaj liczbę od 1 do ${choices.length}.` };
      });
    },
    async multiselect({ message, choices, default: def = [], validate }) {
      write(`${message}\n`);
      choices.forEach((c, i) =>
        write(`  ${i + 1}) ${c.label}${def.includes(c.value) ? ' *' : ''}\n`),
      );
      const defHint = def.length ? 'Enter = zaznaczone *' : 'Enter = żadne';
      const checked = (value) => {
        const error = validate?.(value);
        return error ? { error } : { value };
      };
      return ask(`Numery oddzielone przecinkami, „-” = żadne (${defHint}): `, (raw) => {
        if (raw === '') return checked([...def]);
        if (raw === '-') return checked([]);
        const nums = raw
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > choices.length)) {
          return { error: `Podaj numery od 1 do ${choices.length}.` };
        }
        return checked([...new Set(nums)].sort((x, y) => x - y).map((n) => choices[n - 1].value));
      });
    },
    close: () => rl.close(),
  };
}

/**
 * Prompter ze skryptowanymi odpowiedziami (testy): `answers[id]` albo wartość domyślna.
 * Rzuca błąd, gdy odpowiedź nie przechodzi walidacji – test od razu pokazuje problem.
 * @returns {Prompter & {asked: string[]}}
 */
export function createScriptedPrompter(answers = {}) {
  const asked = [];
  const pick = (q, fallback) => {
    asked.push(q.id);
    return Object.hasOwn(answers, q.id) ? answers[q.id] : fallback;
  };
  return {
    asked,
    say: () => {},
    async text(q) {
      const v = pick(q, q.default ?? '');
      if (v === '' && !q.optional) throw new Error(`Brak odpowiedzi na wymagane pytanie ${q.id}`);
      const err = v === '' ? null : q.validate?.(v);
      if (err) throw new Error(`Odpowiedź na ${q.id} („${v}”) odrzucona: ${err}`);
      return v;
    },
    async confirm(q) {
      return pick(q, q.default ?? false);
    },
    async password(q) {
      const v = pick(q, '');
      if (v === '' && !q.optional) throw new Error(`Brak odpowiedzi na wymagane pytanie ${q.id}`);
      return v;
    },
    async select(q) {
      const v = pick(q, q.default);
      if (!q.choices.some((c) => c.value === v))
        throw new Error(`Niedozwolona odpowiedź na ${q.id}: ${v}`);
      return v;
    },
    async multiselect(q) {
      const v = pick(q, q.default ?? []);
      const err = q.validate?.(v);
      if (err) throw new Error(`Odpowiedź na ${q.id} odrzucona: ${err}`);
      return v;
    },
    close: () => {},
  };
}
