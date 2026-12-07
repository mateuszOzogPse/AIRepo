import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, readdir, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signAab, parseJarsignerVerify, parsePrintcertSha256 } from '../../src/core/sign-aab.js';
import { SignError } from '../../src/core/sign-apk.js';
import { createSignStep } from '../../src/core/sign-step.js';
import { verifyKeystore } from '../../src/core/keystore.js';
import { SigningSecrets } from '../../src/core/signing.js';
import { zipStored, binaryManifest } from '../support/fake-apk.js';
import { hasJdk, createTestKeystore } from '../support/android-tools.js';

let tmp;
before(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb aab '));
});
after(async () => {
  await rm(tmp, { recursive: true, force: true });
});

/** Struktura jak w AAB (dla jarsigner to zwykły ZIP). */
const fakeAab = () =>
  zipStored([
    ['BundleConfig.pb', Buffer.from([0x0a, 0x00])],
    ['base/manifest/AndroidManifest.xml', binaryManifest()],
    ['base/dex/classes.dex', Buffer.alloc(64, 1)],
  ]);

test('parseJarsignerVerify / parsePrintcertSha256', () => {
  assert.deepEqual(parseJarsignerVerify('jar verified.\n\nWarning: self-signed'), {
    verified: true,
  });
  assert.equal(parseJarsignerVerify('no manifest.\n\njar is unsigned.').verified, false);
  assert.match(
    parseJarsignerVerify('jarsigner: java.lang.SecurityException: SHA-256 digest error for x')
      .reason,
    /SecurityException/,
  );
  assert.equal(
    parsePrintcertSha256('Owner: CN=Test\n\t SHA1: AA\n\t SHA256: CE:74:7E:22\n'),
    'ce747e22',
  );
});

const ok = (stdout) => ({ code: 0, stdout, stderr: '' });

test('signAab (atrapy, Windows): jarsigner z :env, weryfikacja, odcisk, brak plików tymczasowych', async () => {
  const out = path.join(tmp, 'd1', 'release-signed.aab');
  const calls = [];
  const run = async (cmd, args, opts) => {
    calls.push({ cmd: path.win32.basename(cmd), args, env: opts.env });
    if (args.includes('-signedjar')) {
      await writeFile(args[args.indexOf('-signedjar') + 1], 'aab');
      return ok('jar signed.');
    }
    if (args.includes('-verify')) return ok('jar verified.');
    return ok('Owner: CN=Test\n SHA256: CE:74:7E');
  };
  const res = await signAab({
    input: 'C:\\build\\app-appstore-release.aab',
    output: out,
    keystore: 'C:\\ks.jks',
    alias: 'app',
    secrets: new SigningSecrets('tajne1'),
    javaHome: 'C:\\jdk17',
    expectedSha256: 'ce747e',
    platform: 'win32',
    run,
  });
  assert.deepEqual(
    calls.map((c) => c.cmd),
    ['jarsigner.exe', 'jarsigner.exe', 'keytool.exe'],
  );
  for (const c of calls) {
    assert.equal(c.args.join(' ').includes('tajne'), false);
    assert.deepEqual(c.env, { MXNB_KEYSTORE_PASS: 'tajne1', MXNB_KEY_PASS: 'tajne1' });
  }
  assert.ok(calls[0].args.includes('-storepass:env') && calls[0].args.includes('-keypass:env'));
  assert.equal(res.certSha256, 'ce747e');
  assert.equal(await readFile(out, 'utf8'), 'aab');
  assert.deepEqual(await readdir(path.dirname(out)), ['release-signed.aab']);

  await assert.rejects(
    signAab({
      input: 'x',
      output: path.join(tmp, 'd2', 'r.aab'),
      keystore: 'k',
      alias: 'a',
      secrets: new SigningSecrets('p'),
      expectedSha256: 'AA',
      platform: 'linux',
      run,
    }),
    /odcisk certyfikatu w AAB .* różni się/,
  );
  assert.equal(existsSync(path.join(tmp, 'd2', 'r.aab')), false);

  const unsignedRun = async (cmd, args) =>
    args.includes('-verify')
      ? { code: 0, stdout: 'jar is unsigned.', stderr: '' }
      : run(cmd, args, { env: {} });
  await assert.rejects(
    signAab({
      input: 'x',
      output: path.join(tmp, 'd3', 'r.aab'),
      keystore: 'k',
      alias: 'a',
      secrets: new SigningSecrets('p'),
      platform: 'linux',
      run: unsignedRun,
    }),
    (err) => err instanceof SignError && /plik nie jest podpisany/.test(err.message),
  );
});

test('krok sign z AAB: release-signed.apk i release-signed.aab w katalogu wynikowym', async () => {
  const sdk = path.join(tmp, 'sdk', 'build-tools', '37.0.0');
  await mkdir(path.join(sdk, 'lib'), { recursive: true });
  await writeFile(path.join(sdk, 'zipalign'), '');
  await writeFile(path.join(sdk, 'lib', 'apksigner.jar'), '');
  const VERIFY = `Verifies
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): true
Signer #1 certificate SHA-256 digest: ce747e`;
  const run = async (cmd, args) => {
    const outIdx = args.indexOf('--out');
    if (outIdx >= 0) await writeFile(args[outIdx + 1], 'apk');
    if (args.includes('-signedjar')) await writeFile(args[args.indexOf('-signedjar') + 1], 'aab');
    if (args.includes('verify')) return ok(VERIFY);
    if (args.includes('-verify')) return ok('jar verified.');
    if (args.includes('-printcert')) return ok('SHA256: CE:74:7E');
    return ok('');
  };
  const config = {
    outputDir: path.join(tmp, 'dist'),
    app: { appName: 'App', appVersion: '2.0.0', buildNumber: 3 },
  };
  const logs = [];
  const res = await createSignStep(config, { run, platform: 'linux', env: {} }).run({
    options: {
      signing: { sign: true, keystore: '/k.jks', alias: 'a', secrets: new SigningSecrets('p') },
    },
    outputs: {
      gradle: { releaseApk: '/r.apk', releaseAab: '/r.aab' },
      preflight: { androidHome: path.join(tmp, 'sdk'), javaHomeGradle: '/jdk' },
      signing: { certSha256: 'CE:74:7E' },
    },
    log: (m) => logs.push(m),
  });
  const dir = path.join(tmp, 'dist', 'App', '2.0.0-b3');
  assert.equal(res.apk, path.join(dir, 'release-signed.apk'));
  assert.equal(res.aab, path.join(dir, 'release-signed.aab'));
  assert.deepEqual((await readdir(dir)).sort(), ['release-signed.aab', 'release-signed.apk']);
  assert.match(logs.join('\n'), /release-signed\.aab \(jarsigner, jar verified/);
});

test('podpis AAB prawdziwym jarsigner: jar verified, odcisk = keystore', async (t) => {
  if (!hasJdk) return t.skip('brak JDK w PATH');
  const ks = path.join(tmp, 'upload key.jks');
  createTestKeystore(ks, { storePass: 'storepass1', keyPass: 'keypass22' });
  const secrets = new SigningSecrets('storepass1', 'keypass22');
  const info = await verifyKeystore({ keystore: ks, alias: 'app', secrets });
  const input = path.join(tmp, 'app-appstore-release.aab');
  await writeFile(input, fakeAab());
  const before = await readFile(input);
  const output = path.join(tmp, 'real dist', 'release-signed.aab');
  const res = await signAab({
    input,
    output,
    keystore: ks,
    alias: 'app',
    secrets,
    expectedSha256: info.sha256,
  });
  assert.equal(res.certSha256, info.sha256.replace(/:/g, '').toLowerCase());
  assert.ok(existsSync(output));
  assert.deepEqual(await readFile(input), before, 'plik z Gradle nietknięty');

  await assert.rejects(
    signAab({
      input,
      output: path.join(tmp, 'real dist', 'bad.aab'),
      keystore: ks,
      alias: 'app',
      secrets: new SigningSecrets('storepass1', 'zle'),
    }),
    (err) => err instanceof SignError && /jarsigner \(AAB\) nie powiódł się/.test(err.message),
  );
});
