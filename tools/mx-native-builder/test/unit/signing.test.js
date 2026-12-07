import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decideSigning,
  createSigningStep,
  effectiveMode,
  SigningError,
  SigningSecrets,
} from '../../src/core/signing.js';
import { createScriptedPrompter } from '../../src/cli/prompter.js';

const KS = { keystore: 'C:\\keystores\\app.jks', alias: 'app' };
const ENV_SET = { MXNB_KEYSTORE_PASS: 'tajne-ks', MXNB_KEY_PASS: 'tajne-key' };

/**
 * Macierz T2.2: tryb (3) × zmienne (2) × TTY (2) = 12 przypadków.
 * W TTY bez zmiennych menu odpowiada „podaj hasła” (wartość domyślna).
 */
const MATRIX = [
  // tryb, env, tty, oczekiwany wynik
  ['sign', true, true, { sign: true, source: 'env' }],
  ['sign', true, false, { sign: true, source: 'env' }],
  ['sign', false, true, { sign: true, source: 'prompt' }],
  ['sign', false, false, { error: 'NO_PASSWORD_NONINTERACTIVE' }],
  ['unsigned', true, true, { sign: false }],
  ['unsigned', true, false, { sign: false }],
  ['unsigned', false, true, { sign: false }],
  ['unsigned', false, false, { sign: false }],
  ['ask', true, true, { sign: true, source: 'env' }],
  ['ask', true, false, { sign: true, source: 'env' }],
  ['ask', false, true, { sign: true, source: 'prompt' }],
  ['ask', false, false, { error: 'NO_PASSWORD_NONINTERACTIVE' }],
];

for (const [mode, hasEnv, tty, expected] of MATRIX) {
  test(`decyzja o podpisie: tryb=${mode}, zmienne=${hasEnv ? 'tak' : 'nie'}, TTY=${tty ? 'tak' : 'nie'} → ${expected.error ?? (expected.sign ? `podpis (${expected.source})` : 'bez podpisu')}`, async () => {
    const prompter = createScriptedPrompter({ keystorePass: 'wpisane-ks', keyPass: '' });
    let created = 0;
    const run = () =>
      decideSigning({
        signing: { mode, ...KS },
        env: hasEnv ? ENV_SET : {},
        interactive: tty,
        getPrompter: () => {
          created++;
          return prompter;
        },
      });
    if (expected.error) {
      await assert.rejects(run, (err) => {
        assert.ok(err instanceof SigningError);
        assert.equal(err.code, expected.error);
        assert.match(err.message, /MXNB_KEYSTORE_PASS/);
        assert.match(err.message, /--unsigned/);
        return true;
      });
      assert.equal(created, 0, 'bez TTY nie wolno tworzyć promptera');
      return;
    }
    const d = await run();
    assert.equal(d.sign, expected.sign);
    if (!expected.sign) {
      assert.equal(d.secrets, undefined);
      assert.equal(created, 0, 'bez podpisu nie pytamy');
      return;
    }
    assert.equal(d.source, expected.source);
    assert.equal(d.keystore, KS.keystore);
    assert.equal(d.alias, KS.alias);
    if (expected.source === 'env') {
      assert.equal(created, 0, 'hasła w zmiennych – bez pytań');
      assert.equal(d.secrets.storePass, 'tajne-ks');
      assert.equal(d.secrets.keyPass, 'tajne-key');
    } else {
      assert.deepEqual(prompter.asked, ['signingChoice', 'keystorePass', 'keyPass']);
      assert.equal(d.secrets.storePass, 'wpisane-ks');
      assert.equal(d.secrets.keyPass, 'wpisane-ks', 'Enter = hasło keystore');
    }
  });
}

test('brak MXNB_KEY_PASS → hasło klucza = hasło keystore', async () => {
  const d = await decideSigning({
    signing: { mode: 'sign', ...KS },
    env: { MXNB_KEYSTORE_PASS: 'x1' },
    interactive: false,
  });
  assert.equal(d.secrets.keyPass, 'x1');
  assert.deepEqual(d.secrets.env(), { MXNB_KEYSTORE_PASS: 'x1', MXNB_KEY_PASS: 'x1' });
});

test('menu: [2] bez podpisu i [3] przerwij', async () => {
  const base = { signing: { mode: 'ask', ...KS }, env: {}, interactive: true };
  const d = await decideSigning({
    ...base,
    getPrompter: () => createScriptedPrompter({ signingChoice: 'unsigned' }),
  });
  assert.equal(d.sign, false);
  assert.match(d.reason, /wybór użytkownika/);
  await assert.rejects(
    decideSigning({
      ...base,
      getPrompter: () => createScriptedPrompter({ signingChoice: 'abort' }),
    }),
    (err) => err instanceof SigningError && err.code === 'ABORTED',
  );
});

test('menu: osobne hasło klucza', async () => {
  const d = await decideSigning({
    signing: { mode: 'sign', ...KS },
    env: {},
    interactive: true,
    getPrompter: () => createScriptedPrompter({ keystorePass: 'a', keyPass: 'b' }),
  });
  assert.equal(d.secrets.storePass, 'a');
  assert.equal(d.secrets.keyPass, 'b');
});

test('opcje CLI nadpisują signing.mode', async () => {
  assert.equal(effectiveMode({ mode: 'ask' }, 'unsigned'), 'unsigned');
  assert.equal(effectiveMode({ mode: 'unsigned' }, 'sign'), 'sign');
  assert.equal(effectiveMode({}, undefined), 'ask');
  const d = await decideSigning({
    signing: { mode: 'sign', ...KS },
    cliMode: 'unsigned',
    env: ENV_SET,
    interactive: true,
  });
  assert.equal(d.sign, false);
  assert.match(d.reason, /--unsigned/);
  const s = await decideSigning({
    signing: { mode: 'unsigned', ...KS },
    cliMode: 'sign',
    env: ENV_SET,
    interactive: false,
  });
  assert.equal(s.sign, true);
});

test('--sign bez keystore → błąd; ask bez keystore → bez podpisu z ostrzeżeniem', async () => {
  await assert.rejects(
    decideSigning({ signing: { mode: 'ask' }, cliMode: 'sign', env: ENV_SET, interactive: true }),
    (err) => err.code === 'NO_KEYSTORE' && /--sign wymaga signing\.keystore/.test(err.message),
  );
  const d = await decideSigning({ signing: { mode: 'ask' }, env: {}, interactive: false });
  assert.equal(d.sign, false);
  assert.match(d.warning, /BEZ podpisu/);
});

test('SigningSecrets nie ujawnia haseł przy serializacji', () => {
  const s = new SigningSecrets('tajne1', 'tajne2');
  const json = JSON.stringify({ s, d: { secrets: s } });
  assert.equal(json.includes('tajne'), false);
});

test('krok signing: hasła tylko w sesji, w wyniku (state.json) brak haseł', async () => {
  const secrets = [];
  const logs = [];
  const session = { addSecret: (x) => secrets.push(x) };
  const step = createSigningStep(
    { signing: { mode: 'ask', ...KS } },
    { env: ENV_SET, interactive: false },
  );
  assert.equal(step.always, true);
  const out = await step.run({ options: session, log: (m) => logs.push(m) });
  assert.deepEqual(out, {
    sign: true,
    source: 'env',
    reason: 'hasła ze zmiennych MXNB_KEYSTORE_PASS / MXNB_KEY_PASS',
    keystore: KS.keystore,
    alias: KS.alias,
  });
  assert.equal(JSON.stringify(out).includes('tajne'), false);
  assert.deepEqual(secrets, ['tajne-ks', 'tajne-key']);
  assert.equal(session.signing.secrets.storePass, 'tajne-ks');
  assert.match(logs.join('\n'), /Podpis: TAK/);
  assert.equal(logs.join('\n').includes('tajne'), false);
});
