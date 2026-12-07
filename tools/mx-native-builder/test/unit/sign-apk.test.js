import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  findBuildTools,
  parseApksignerVerify,
  normalizeDigest,
  signApk,
  distDir,
  SignError,
} from '../../src/core/sign-apk.js';
import { verifyKeystore } from '../../src/core/keystore.js';
import { createSignStep } from '../../src/core/sign-step.js';
import { SigningSecrets } from '../../src/core/signing.js';
import { fakeApk } from '../support/fake-apk.js';
import { hasJdk, createTestKeystore, testAndroidHome } from '../support/android-tools.js';

let tmp;
let realHome = null;
let realDir;
before(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb sign '));
  realDir = path.join(tmp, 'real tools');
  await mkdir(realDir, { recursive: true });
  realHome = await testAndroidHome(realDir);
});
after(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function fakeSdk(name, versions, platform = 'win32') {
  const home = path.join(tmp, name);
  for (const [v, complete] of versions) {
    const dir = path.join(home, 'build-tools', v);
    await mkdir(path.join(dir, 'lib'), { recursive: true });
    await writeFile(path.join(dir, platform === 'win32' ? 'zipalign.exe' : 'zipalign'), '');
    if (complete) await writeFile(path.join(dir, 'lib', 'apksigner.jar'), '');
  }
  return home;
}

test('findBuildTools: najnowsza kompletna wersja, stabilna przed -rc', async () => {
  const home = await fakeSdk('sdk1', [
    ['34.0.0', true],
    ['37.0.0-rc1', true],
    ['37.0.0', true],
    ['38.0.0', false],
    ['debian', true],
  ]);
  const bt = await findBuildTools(home, { platform: 'win32' });
  assert.equal(bt.version, '37.0.0');
  assert.match(bt.zipalign, /37\.0\.0[\\/]zipalign\.exe$/);
  await assert.rejects(
    findBuildTools(path.join(tmp, 'brak'), { platform: 'win32' }),
    (err) => err instanceof SignError && /sdkmanager "build-tools;37\.0\.0"/.test(err.message),
  );
});

const VERIFY_OUT = `Verifies
Verified using v1 scheme (JAR signing): false
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): true
Verified using v3.1 scheme (APK Signature Scheme v3.1): false
Verified using v4 scheme (APK Signature Scheme v4): false
Number of signers: 1
Signer #1 certificate DN: CN=Test
Signer #1 certificate SHA-256 digest: CE747E22190d86e6
Signer #1 certificate SHA-1 digest: 324455`;

test('parseApksignerVerify i normalizeDigest', () => {
  const r = parseApksignerVerify(VERIFY_OUT);
  assert.equal(r.verified, true);
  assert.deepEqual(r.schemes, { v1: false, v2: true, v3: true, 'v3.1': false, v4: false });
  assert.equal(r.signers, 1);
  assert.equal(r.sha256, 'ce747e22190d86e6');
  assert.equal(r.dn, 'CN=Test');
  assert.equal(normalizeDigest('CE:74:7E:22'), 'ce747e22');
  assert.equal(parseApksignerVerify('DOES NOT VERIFY').verified, false);
  // nowsze build-tools (Windows, 37.0.0) z --min-sdk-version, CRLF
  const nowy = parseApksignerVerify(
    'Verifies\r\nVerified using v2 scheme (APK Signature Scheme v2): true\r\n' +
      'Signer (minSdkVersion=24, maxSdkVersion=2147483647) certificate DN: CN=mxnb test\r\n' +
      'Signer (minSdkVersion=24, maxSdkVersion=2147483647) certificate SHA-256 digest: AB:CD:01\r\n',
  );
  assert.equal(nowy.sha256, 'abcd01');
  assert.equal(nowy.dn, 'CN=mxnb test');
  // 37.0.0 na Windows dla APK z v3 (wynik od użytkownika): „V3.0 Signer: …”
  const v3 = parseApksignerVerify(
    'Verifies\r\nVerified using v2 scheme (APK Signature Scheme v2): true\r\n' +
      'Verified using v3 scheme (APK Signature Scheme v3): true\r\nNumber of signers: 1\r\n' +
      'V3.0 Signer: certificate DN: CN=mxnb test\r\n' +
      'V3.0 Signer: certificate SHA-256 digest: 12e8447db9554cb5d1d17d04bd580cf1634f66fcd950a2d1735304171d52f126\r\n' +
      'V3.0 Signer: public key SHA-256 digest: 220911bd7cc285d797ab37b69413f2128b01b4bda55479ecf80906150ef026ef\r\n',
  );
  assert.equal(v3.sha256, '12e8447db9554cb5d1d17d04bd580cf1634f66fcd950a2d1735304171d52f126');
  assert.equal(v3.dn, 'CN=mxnb test');
  assert.equal(v3.signers, 1);
});

test('signApk (atrapy, Windows): hasła przez env:, zipalign tylko gdy trzeba, weryfikacja odcisku', async () => {
  const home = await fakeSdk('sdk2', [['37.0.0', true]]);
  const out = path.join(tmp, 'dist2', 'release-signed.apk');
  const calls = [];
  const run = async (cmd, args, opts) => {
    calls.push({ cmd: path.win32.basename(cmd), args, env: opts.env });
    if (args[0] === '-c') return { code: 1, stdout: '', stderr: '' };
    if (args.includes('sign')) {
      await writeFile(args[args.indexOf('--out') + 1], 'signed');
      return { code: 0, stdout: '', stderr: '' };
    }
    if (args.includes('verify')) return { code: 0, stdout: VERIFY_OUT, stderr: '' };
    return { code: 0, stdout: '', stderr: '' };
  };
  const res = await signApk({
    input: 'C:\\in.apk',
    output: out,
    keystore: 'C:\\ks.jks',
    alias: 'app',
    secrets: new SigningSecrets('tajne1', 'tajne2'),
    javaHome: 'C:\\jdk17',
    androidHome: home,
    expectedSha256: 'CE:74:7E:22:19:0D:86:E6',
    platform: 'win32',
    run,
  });
  assert.deepEqual(
    calls.map((c) => c.cmd),
    ['zipalign.exe', 'zipalign.exe', 'java.exe', 'java.exe'],
  );
  assert.deepEqual(calls[1].args.slice(0, 4), ['-p', '-f', '4', 'C:\\in.apk']);
  const sign = calls[2].args;
  assert.equal(sign[sign.indexOf('--ks-pass') + 1], 'env:MXNB_KEYSTORE_PASS');
  assert.equal(sign[sign.indexOf('--key-pass') + 1], 'env:MXNB_KEY_PASS');
  assert.equal(sign[sign.indexOf('--v4-signing-enabled') + 1], 'false');
  for (const c of calls) {
    assert.equal(c.args.join(' ').includes('tajne'), false, 'hasło w linii poleceń');
    assert.deepEqual(c.env, { MXNB_KEYSTORE_PASS: 'tajne1', MXNB_KEY_PASS: 'tajne2' });
  }
  assert.ok(calls[3].args.includes('--min-sdk-version'));
  assert.equal(res.aligned, 'realigned');
  assert.equal(res.certSha256, 'ce747e22190d86e6');
  assert.equal(await readFile(out, 'utf8'), 'signed');
  assert.deepEqual(
    await readdir(path.dirname(out)),
    ['release-signed.apk'],
    'bez plików tymczasowych',
  );

  // inny certyfikat niż w keystore → błąd, brak pliku wynikowego
  await rm(out);
  await assert.rejects(
    signApk({
      input: 'C:\\in.apk',
      output: out,
      keystore: 'k',
      alias: 'a',
      secrets: new SigningSecrets('p'),
      androidHome: home,
      expectedSha256: 'AA:BB',
      platform: 'win32',
      run,
    }),
    /różni się od certyfikatu keystore/,
  );
  assert.equal(existsSync(out), false);
});

test('signApk: brak v3 w weryfikacji → błąd', async () => {
  const home = await fakeSdk('sdk3', [['37.0.0', true]], 'linux');
  const run = async (cmd, args) => {
    if (args.includes('sign')) await writeFile(args[args.indexOf('--out') + 1], 's');
    if (args.includes('verify'))
      return { code: 0, stdout: VERIFY_OUT.replace('v3): true', 'v3): false'), stderr: '' };
    return { code: 0, stdout: '', stderr: '' };
  };
  await assert.rejects(
    signApk({
      input: '/in.apk',
      output: path.join(tmp, 'd3', 'x.apk'),
      keystore: 'k',
      alias: 'a',
      secrets: new SigningSecrets('p'),
      androidHome: home,
      platform: 'linux',
      run,
    }),
    /oczekiwano podpisu v2 i v3, jest: .*v3=false/,
  );
});

test('krok sign: bez podpisu nic nie robi; z podpisem → <dist>/release-signed.apk', async () => {
  const config = {
    outputDir: path.join(tmp, 'dist'),
    app: { appName: 'App', appVersion: '1.2.3', buildNumber: 7 },
  };
  assert.equal(distDir(config), path.join(tmp, 'dist', 'App', '1.2.3-b7'));
  const logs = [];
  const step = createSignStep(config);
  assert.deepEqual(
    await step.run({
      options: { signing: { sign: false, reason: 'opcja --unsigned' } },
      log: (m) => logs.push(m),
    }),
    { signed: false },
  );
  assert.match(logs[0], /Podpis pominięty \(opcja --unsigned\)/);

  const home = await fakeSdk('sdk4', [['37.0.0', true]], 'linux');
  const calls = [];
  const step2 = createSignStep(config, {
    platform: 'linux',
    env: {},
    run: async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args.includes('sign')) await writeFile(args[args.indexOf('--out') + 1], 's');
      if (args.includes('verify')) return { code: 0, stdout: VERIFY_OUT, stderr: '' };
      return { code: 0, stdout: '', stderr: '' };
    },
  });
  const out = await step2.run({
    options: {
      signing: { sign: true, keystore: '/k.jks', alias: 'a', secrets: new SigningSecrets('p') },
    },
    outputs: {
      gradle: { releaseApk: '/in.apk' },
      preflight: { androidHome: home, javaHomeGradle: '/jdk17' },
      signing: { certSha256: 'CE:74:7E:22:19:0D:86:E6' },
    },
    log: (m) => logs.push(m),
  });
  assert.equal(out.signed, true);
  assert.equal(out.apk, path.join(tmp, 'dist', 'App', '1.2.3-b7', 'release-signed.apk'));
  assert.ok(existsSync(out.apk));
  assert.equal(calls[0][0], path.join(home, 'build-tools', '37.0.0', 'zipalign'));
  assert.equal(calls[1][0], '/jdk17/bin/java');
  assert.match(logs.at(-1), /Podpisano: .*release-signed\.apk \(v2\+v3/);
  await assert.rejects(
    createSignStep(config).run({
      options: { signing: { sign: true } },
      outputs: {},
      log: () => {},
    }),
    /brak releaseApk z kroku gradle/,
  );
});

// --- prawdziwe zipalign + apksigner + keytool ---

test('podpis prawdziwym apksigner: v2+v3, odcisk = keystore, hasła spoza linii poleceń', async (t) => {
  if (!realHome || !hasJdk) return t.skip('brak build-tools (zipalign/apksigner) lub JDK');
  const ks = path.join(realDir, 'release key.jks');
  createTestKeystore(ks, { storePass: 'storepass1', keyPass: 'keypass22' });
  const secrets = new SigningSecrets('storepass1', 'keypass22');
  const info = await verifyKeystore({ keystore: ks, alias: 'app', secrets });
  const input = path.join(realDir, 'app-appstore-release-unsigned.apk');
  await writeFile(input, fakeApk());
  const before = await readFile(input);
  const output = path.join(realDir, 'dist dir', 'release-signed.apk');
  const res = await signApk({
    input,
    output,
    keystore: ks,
    alias: 'app',
    secrets,
    androidHome: realHome,
    expectedSha256: info.sha256,
  });
  assert.equal(res.schemes.v2, true);
  assert.equal(res.schemes.v3, true);
  assert.equal(res.certSha256, normalizeDigest(info.sha256));
  assert.equal(res.aligned, 'realigned', 'atrapa APK nie jest wyrównana');
  assert.ok(existsSync(output));
  assert.equal(existsSync(`${output}.idsig`), false, 'v4 wyłączony');
  assert.deepEqual(await readFile(input), before, 'plik wejściowy nietknięty (D11)');

  // drugi podpis już wyrównanego pliku – bez zipalign
  const res2 = await signApk({
    input: output,
    output: path.join(realDir, 'dist dir', 'again.apk'),
    keystore: ks,
    alias: 'app',
    secrets,
    androidHome: realHome,
  });
  assert.equal(res2.aligned, 'already');

  // złe hasło klucza → czytelny błąd apksigner
  await assert.rejects(
    signApk({
      input,
      output: path.join(realDir, 'dist dir', 'bad.apk'),
      keystore: ks,
      alias: 'app',
      secrets: new SigningSecrets('storepass1', 'zle'),
      androidHome: realHome,
    }),
    (err) => err instanceof SignError && /apksigner sign nie powiódł się/.test(err.message),
  );
});
