/**
 * Decyzja o podpisie (D9, D10) – zapada w kroku `signing`, zaraz po preflight i przed MxBuild.
 *
 * Hasła pochodzą wyłącznie ze zmiennych `MXNB_KEYSTORE_PASS` / `MXNB_KEY_PASS` (brak `MXNB_KEY_PASS` →
 * hasło keystore) albo – tylko w terminalu – z menu (wpisane hasła nie są nigdzie zapisywane). Hasła trzyma
 * wyłącznie obiekt `SigningSecrets` w pamięci; do stanu pipeline'u (`state.json`) trafia tylko decyzja.
 */

export const ENV_KEYSTORE_PASS = 'MXNB_KEYSTORE_PASS';
export const ENV_KEY_PASS = 'MXNB_KEY_PASS';

/** Błąd decyzji o podpisie (brak haseł w trybie nieinteraktywnym, przerwanie przez użytkownika…). */
export class SigningError extends Error {
  constructor(message, { code } = {}) {
    super(message);
    this.name = 'SigningError';
    this.code = code;
  }
}

const HOW_TO_SET_ENV =
  `ustaw zmienną ${ENV_KEYSTORE_PASS} (i ${ENV_KEY_PASS}, jeśli hasło klucza jest inne) w bieżącej sesji ` +
  `PowerShell, np. $env:${ENV_KEYSTORE_PASS} = Read-Host 'Hasło keystore' (nie używaj setx – zapisuje hasło ` +
  `jawnym tekstem w rejestrze), albo uruchom z --unsigned`;

/**
 * Hasła podpisu – tylko w pamięci. `toJSON` celowo nie zwraca haseł (ochrona przed przypadkowym zapisem).
 */
export class SigningSecrets {
  #storePass;
  #keyPass;
  constructor(storePass, keyPass) {
    this.#storePass = storePass;
    this.#keyPass = keyPass || storePass;
  }
  get storePass() {
    return this.#storePass;
  }
  get keyPass() {
    return this.#keyPass;
  }
  /** Zmienne środowiskowe dla procesów potomnych (`-storepass:env`, `--ks-pass env:`). */
  env() {
    return { [ENV_KEYSTORE_PASS]: this.#storePass, [ENV_KEY_PASS]: this.#keyPass };
  }
  toJSON() {
    return '***';
  }
}

/**
 * Wyznacza tryb: opcja CLI (`--sign` / `--unsigned`) nadpisuje `signing.mode`.
 * @param {{mode?: string}} signing
 * @param {'sign'|'unsigned'|undefined} cliMode
 */
export function effectiveMode(signing = {}, cliMode) {
  return cliMode ?? signing.mode ?? 'ask';
}

/**
 * Decyzja o podpisie.
 *
 * | tryb     | hasło w env | terminal | wynik                                   |
 * |----------|-------------|----------|-----------------------------------------|
 * | unsigned | –           | –        | bez podpisu                             |
 * | sign/ask | tak         | –        | podpis (hasła z env)                    |
 * | sign/ask | nie         | tak      | menu: [1] hasła / [2] bez podpisu / [3] |
 * | sign/ask | nie         | nie      | błąd (nigdy cichy fallback)             |
 *
 * `ask` bez skonfigurowanego keystore → bez podpisu z ostrzeżeniem (nie ma czym podpisać).
 *
 * @param {object} opts
 * @param {{mode?: string, keystore?: string, alias?: string}} opts.signing  sekcja `signing` konfiguracji
 * @param {'sign'|'unsigned'} [opts.cliMode]
 * @param {Record<string, string|undefined>} opts.env
 * @param {boolean} opts.interactive  czy można zadawać pytania (stdin i stdout to terminal)
 * @param {() => import('../cli/prompter.js').Prompter} [opts.getPrompter]  tworzony dopiero, gdy potrzebny
 * @returns {Promise<{sign: boolean, source: 'env'|'prompt'|null, reason: string, warning?: string,
 *   keystore?: string, alias?: string, secrets?: SigningSecrets}>}
 */
export async function decideSigning({ signing = {}, cliMode, env, interactive, getPrompter }) {
  const mode = effectiveMode(signing, cliMode);
  if (mode === 'unsigned') {
    return {
      sign: false,
      source: null,
      reason: cliMode ? 'opcja --unsigned' : 'signing.mode = unsigned',
    };
  }

  const { keystore, alias } = signing;
  if (!keystore || !alias) {
    if (mode === 'sign') {
      throw new SigningError(
        `${cliMode ? 'opcja --sign' : 'signing.mode = sign'} wymaga signing.keystore i signing.alias w build-config.json.`,
        { code: 'NO_KEYSTORE' },
      );
    }
    return {
      sign: false,
      source: null,
      reason: 'brak signing.keystore / signing.alias w konfiguracji',
      warning:
        'APK zostanie zbudowany BEZ podpisu: w build-config.json nie ma signing.keystore i signing.alias. ' +
        'Aby podpisywać, uzupełnij je (lub uruchom mxnb init); aby ukryć to ostrzeżenie – signing.mode = unsigned.',
    };
  }

  const storePass = env[ENV_KEYSTORE_PASS];
  if (storePass) {
    return {
      sign: true,
      source: 'env',
      reason: `hasła ze zmiennych ${ENV_KEYSTORE_PASS}${env[ENV_KEY_PASS] ? ` / ${ENV_KEY_PASS}` : ''}`,
      keystore,
      alias,
      secrets: new SigningSecrets(storePass, env[ENV_KEY_PASS]),
    };
  }

  if (!interactive) {
    throw new SigningError(
      `brak hasła do keystore (zmienna ${ENV_KEYSTORE_PASS} nie jest ustawiona), a tryb jest nieinteraktywny – ` +
        `nie mogę zapytać o hasło. Naprawa: ${HOW_TO_SET_ENV}.`,
      { code: 'NO_PASSWORD_NONINTERACTIVE' },
    );
  }

  const p = getPrompter();
  p.say(
    `Podpis APK: zmienna ${ENV_KEYSTORE_PASS} nie jest ustawiona (keystore: ${keystore}, alias: ${alias}).`,
  );
  const choice = await p.select({
    id: 'signingChoice',
    message: 'Co zrobić?',
    choices: [
      { value: 'enter', label: 'Podaj hasła teraz (nie zostaną zapisane)' },
      { value: 'unsigned', label: 'Buduj bez podpisu' },
      { value: 'abort', label: 'Przerwij' },
    ],
    default: 'enter',
  });
  if (choice === 'abort') {
    throw new SigningError('przerwano na życzenie użytkownika (wybór w menu podpisu).', {
      code: 'ABORTED',
    });
  }
  if (choice === 'unsigned') {
    return { sign: false, source: null, reason: 'wybór użytkownika w menu podpisu' };
  }
  const typedStore = await p.password({ id: 'keystorePass', message: 'Hasło keystore' });
  const typedKey = await p.password({
    id: 'keyPass',
    message: 'Hasło klucza (Enter = takie samo jak keystore)',
    optional: true,
  });
  return {
    sign: true,
    source: 'prompt',
    reason: 'hasła podane w terminalu',
    keystore,
    alias,
    secrets: new SigningSecrets(typedStore, typedKey),
  };
}

/**
 * Krok pipeline'u „signing” (część kroku 0). Wykonywany zawsze – także przy `--from` – bo hasła żyją tylko
 * w pamięci bieżącego uruchomienia.
 *
 * `session` (z `ctx.options`) to obiekt współdzielony przez kroki jednego uruchomienia:
 * `session.signing` = decyzja z hasłami (tylko w pamięci), `session.addSecret(s)` = maskowanie w logach.
 *
 * @param {object} config
 * @param {{cliMode?: 'sign'|'unsigned', env?: object, interactive?: boolean, getPrompter?: Function,
 *   verify?: (decision: object, ctx: object) => Promise<object|void>}} [deps]
 */
export function createSigningStep(config, deps = {}) {
  return {
    id: 'signing',
    title: 'Decyzja o podpisie',
    always: true,
    async run(ctx) {
      const session = ctx.options ?? {};
      const decision = await decideSigning({
        signing: config.signing,
        cliMode: deps.cliMode,
        env: deps.env ?? process.env,
        interactive: Boolean(deps.interactive),
        getPrompter: deps.getPrompter,
      });
      if (decision.secrets) {
        session.addSecret?.(decision.secrets.storePass);
        session.addSecret?.(decision.secrets.keyPass);
      }
      session.signing = decision;
      if (decision.warning) ctx.log(decision.warning, 'warn');
      ctx.log(
        decision.sign
          ? `Podpis: TAK (${decision.reason}), keystore ${decision.keystore}, alias ${decision.alias}`
          : `Podpis: NIE (${decision.reason})`,
      );
      const verified = decision.sign && deps.verify ? await deps.verify(decision, ctx) : undefined;
      return {
        sign: decision.sign,
        source: decision.source,
        reason: decision.reason,
        ...(decision.sign ? { keystore: decision.keystore, alias: decision.alias } : {}),
        ...(verified ?? {}),
      };
    },
  };
}
