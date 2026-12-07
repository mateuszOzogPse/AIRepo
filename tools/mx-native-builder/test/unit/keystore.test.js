import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  verifyKeystore,
  parseKeytoolList,
  parseJarsigner,
  jdkTool,
  minimalJar,
  KeystoreError,
  createKeystoreVerifier,
} from '../../src/core/keystore.js';
import { SigningSecrets } from '../../src/core/signing.js';

const KS = { keystore: 'C:\\ks\\app.jks', alias: 'app' };
const codeOf = (fn) => {
  try {
    fn();
    return 'OK';
  } catch (err) {
    assert.ok(err instanceof KeystoreError, err.message);
    return err.code;
  }
};

test('jdkTool: ścieżka w JDK (Windows .exe) albo nazwa z PATH', () => {
  assert.equal(
    jdkTool('keytool', 'C:\\Program Files\\Java\\jdk-17', 'win32'),
    'C:\\Program Files\\Java\\jdk-17\\bin\\keytool.exe',
  );
  assert.equal(jdkTool('jarsigner', '/opt/jdk', 'linux'), '/opt/jdk/bin/jarsigner');
  assert.equal(jdkTool('keytool', undefined, 'win32'), 'keytool');
});

test('parseKeytoolList: rozpoznaje przyczyny (komunikaty JDK 17–25)', () => {
  const okOut =
    'Picked up JAVA_TOOL_OPTIONS: x\napp, Dec 7, 2026, PrivateKeyEntry, \nCertificate fingerprint (SHA-256): ce:74:7E\n';
  assert.deepEqual(parseKeytoolList(0, okOut, KS), {
    entryType: 'PrivateKeyEntry',
    sha256: 'CE:74:7E',
  });
  const cases = [
    [
      1,
      'keytool error: java.io.IOException: Keystore was tampered with, or password was incorrect',
      'BAD_STOREPASS',
    ],
    [1, 'keytool error: java.io.IOException: keystore password was incorrect', 'BAD_STOREPASS'],
    [1, 'keytool error: java.lang.Exception: Alias <nope> does not exist', 'BAD_ALIAS'],
    [
      1,
      'keytool error: java.security.KeyStoreException: Unrecognized keystore format.',
      'NOT_KEYSTORE',
    ],
    [1, 'keytool error: java.lang.Exception: coś innego', 'KEYTOOL_FAILED'],
    [
      0,
      'app, Dec 7, 2026, trustedCertEntry,\nCertificate fingerprint (SHA-256): AA',
      'NOT_PRIVATE_KEY',
    ],
  ];
  for (const [code, out, expected] of cases) {
    assert.equal(
      codeOf(() => parseKeytoolList(code, out, KS)),
      expected,
      out,
    );
  }
});

test('parseJarsigner: złe hasło klucza w różnych wersjach JDK', () => {
  assert.equal(
    codeOf(() => parseJarsigner(0, 'jar signed.\n\nWarning: self-signed', KS)),
    'OK',
  );
  for (const out of [
    'jarsigner: key associated with app not a private key',
    'jarsigner: java.security.UnrecoverableKeyException: Cannot recover key',
    'jarsigner error: java.security.UnrecoverableKeyException: Get Key failed: Given final block not properly padded',
  ]) {
    assert.equal(
      codeOf(() => parseJarsigner(1, out, KS)),
      'BAD_KEYPASS',
      out,
    );
  }
  assert.equal(
    codeOf(() => parseJarsigner(1, 'jarsigner error: inne', KS)),
    'JARSIGNER_FAILED',
  );
});

test('verifyKeystore: hasła tylko przez zmienne środowiskowe, nie w argumentach; plik tymczasowy usunięty', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb ks '));
  try {
    const calls = [];
    const run = async (cmd, args, opts) => {
      calls.push({ cmd, args, env: opts.env });
      return cmd.includes('keytool')
        ? {
            code: 0,
            stdout: 'app, x, PrivateKeyEntry,\nCertificate fingerprint (SHA-256): AB:CD',
            stderr: '',
          }
        : { code: 0, stdout: 'jar signed.', stderr: '' };
    };
    const res = await verifyKeystore({
      ...KS,
      secrets: new SigningSecrets('tajne-ks', 'tajne-key'),
      javaHome: 'C:\\jdk17',
      platform: 'win32',
      run,
      isFile: () => true,
      tmpDir: tmp,
    });
    assert.equal(res.sha256, 'AB:CD');
    assert.equal(calls[0].cmd, 'C:\\jdk17\\bin\\keytool.exe');
    assert.equal(calls[1].cmd, 'C:\\jdk17\\bin\\jarsigner.exe');
    for (const c of calls) {
      assert.equal(c.args.join(' ').includes('tajne'), false);
      assert.deepEqual(c.env, { MXNB_KEYSTORE_PASS: 'tajne-ks', MXNB_KEY_PASS: 'tajne-key' });
    }
    assert.ok(calls[0].args.includes('-storepass:env'));
    assert.ok(calls[1].args.includes('-keypass:env'));
    assert.deepEqual(await readdir(tmp), []);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('verifyKeystore: brak pliku → NO_FILE bez uruchamiania keytool', async () => {
  let ran = false;
  await assert.rejects(
    verifyKeystore({
      ...KS,
      secrets: new SigningSecrets('a'),
      isFile: () => false,
      run: async () => (ran = true),
    }),
    (err) => err.code === 'NO_FILE' && /nie znaleziono pliku keystore/.test(err.message),
  );
  assert.equal(ran, false);
});

test('createKeystoreVerifier: JDK z wyniku preflight (javaHomeGradle)', async () => {
  const seen = [];
  const verify = createKeystoreVerifier(
    { javaHome: { gradle: '/z-konfiguracji' } },
    {
      platform: 'linux',
      isFile: () => true,
      run: async (cmd) => (
        seen.push(cmd),
        cmd.endsWith('keytool')
          ? { code: 0, stdout: 'a, b, PrivateKeyEntry,', stderr: '' }
          : { code: 0, stdout: 'jar signed.', stderr: '' }
      ),
    },
  );
  const logs = [];
  const out = await verify(
    { keystore: '/k.jks', alias: 'a', secrets: new SigningSecrets('p') },
    { outputs: { preflight: { javaHomeGradle: '/z-preflight' } }, log: (m) => logs.push(m) },
  );
  assert.deepEqual(seen, ['/z-preflight/bin/keytool', '/z-preflight/bin/jarsigner']);
  assert.deepEqual(out, { keystoreVerified: true, certSha256: null });
  assert.match(logs[0], /Keystore OK/);
});

// --- prawdziwe keytool/jarsigner (pomijane, gdy brak JDK w PATH) ---

const hasJdk =
  spawnSync('keytool', ['-help'], { stdio: 'ignore', shell: false }).error === undefined &&
  spawnSync('jarsigner', ['-help'], { stdio: 'ignore', shell: false }).error === undefined;

let dir;
let ksFile;
before(async () => {
  if (!hasJdk) return;
  dir = await mkdtemp(path.join(os.tmpdir(), 'mxnb keystore '));
  ksFile = path.join(dir, 'test keystore.jks');
  // JKS pozwala na różne hasła keystore i klucza
  const r = spawnSync(
    'keytool',
    [
      '-J-Duser.language=en',
      '-genkeypair',
      '-keystore',
      ksFile,
      '-storetype',
      'JKS',
      '-alias',
      'app',
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '10000',
      '-dname',
      'CN=mxnb test',
      '-storepass:env',
      'T_KS',
      '-keypass:env',
      'T_KP',
    ],
    { env: { ...process.env, T_KS: 'storepass1', T_KP: 'keypass22' }, encoding: 'utf8' },
  );
  assert.equal(r.status, 0, r.stderr);
  await writeFile(path.join(dir, 'smieci.jks'), 'to nie jest keystore');
});
after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

const realCases = [
  ['poprawne hasła', { storePass: 'storepass1', keyPass: 'keypass22' }, 'OK'],
  ['brak pliku', { file: 'brak.jks', storePass: 'storepass1', keyPass: 'keypass22' }, 'NO_FILE'],
  ['złe hasło keystore', { storePass: 'zle-haslo', keyPass: 'keypass22' }, 'BAD_STOREPASS'],
  ['zły alias', { alias: 'inny', storePass: 'storepass1', keyPass: 'keypass22' }, 'BAD_ALIAS'],
  ['złe hasło klucza', { storePass: 'storepass1', keyPass: 'zle-haslo' }, 'BAD_KEYPASS'],
  [
    'brak MXNB_KEY_PASS (= hasło keystore ≠ hasło klucza)',
    { storePass: 'storepass1' },
    'BAD_KEYPASS',
  ],
  ['plik nie jest keystore', { file: 'smieci.jks', storePass: 'storepass1' }, 'NOT_KEYSTORE'],
];

for (const [name, c, expected] of realCases) {
  test(
    `keytool/jarsigner (prawdziwy JDK): ${name} → ${expected}`,
    { skip: !hasJdk && 'brak JDK w PATH' },
    async () => {
      const run = () =>
        verifyKeystore({
          keystore: c.file ? path.join(dir, c.file) : ksFile,
          alias: c.alias ?? 'app',
          secrets: new SigningSecrets(c.storePass, c.keyPass),
        });
      if (expected === 'OK') {
        const res = await run();
        assert.match(res.sha256, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
        assert.equal(res.entryType, 'PrivateKeyEntry');
        return;
      }
      await assert.rejects(run, (err) => {
        assert.equal(err.code, expected, err.message);
        for (const p of ['storepass1', 'keypass22', 'zle-haslo']) {
          assert.equal(err.message.includes(p), false);
        }
        return true;
      });
    },
  );
}

test('minimalJar: poprawny ZIP (sygnatury nagłówków)', () => {
  const b = minimalJar();
  assert.equal(b.readUInt32LE(0), 0x04034b50);
  assert.equal(b.readUInt32LE(b.length - 22), 0x06054b50);
});
