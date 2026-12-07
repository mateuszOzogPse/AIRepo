/**
 * Podpis Android App Bundle (T2.5): `jarsigner -storepass:env -keypass:env` (AAB podpisuje się schematem JAR,
 * apksigner go nie obsługuje), potem `jarsigner -verify` („jar verified.”) i odcisk certyfikatu z
 * `keytool -printcert -jarfile` porównany z keystore. Domyślne algorytmy jarsigner (SHA-256/SHA-384 z RSA
 * albo EC – zależnie od klucza) są akceptowane przez Google Play.
 */
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { runProcess } from './process.js';
import { jdkTool } from './keystore.js';
import { ENV_KEY_PASS, ENV_KEYSTORE_PASS } from './signing.js';
import { normalizeDigest, SignError } from './sign-apk.js';

const EN = ['-J-Duser.language=en', '-J-Duser.country=US'];

/** Wynik `jarsigner -verify`. */
export function parseJarsignerVerify(output) {
  if (/jar verified\./i.test(output)) return { verified: true };
  if (/jar is unsigned/i.test(output))
    return { verified: false, reason: 'plik nie jest podpisany' };
  const line =
    output
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /exception|error|not verified|invalid/i.test(l) && !/^Picked up/.test(l)) ?? '';
  return { verified: false, reason: line || 'brak „jar verified.”' };
}

/** Odcisk SHA-256 pierwszego certyfikatu z `keytool -printcert -jarfile`. */
export function parsePrintcertSha256(output) {
  return normalizeDigest(/SHA256:\s*([0-9A-F:]+)/i.exec(output)?.[1]);
}

/**
 * Podpisuje AAB.
 * @param {{input: string, output: string, keystore: string, alias: string,
 *   secrets: import('./signing.js').SigningSecrets, javaHome?: string, expectedSha256?: string|null,
 *   platform?: string, run?: typeof runProcess, signal?: AbortSignal}} opts
 */
export async function signAab({
  input,
  output,
  keystore,
  alias,
  secrets,
  javaHome,
  expectedSha256,
  platform,
  run,
  signal,
}) {
  run ??= runProcess;
  platform ??= process.platform;
  const jarsigner = jdkTool('jarsigner', javaHome, platform);
  const procOpts = { env: secrets.env(), capture: true, timeoutMs: 10 * 60_000, signal };
  await mkdir(path.dirname(output), { recursive: true });
  const tmp = await mkdtemp(path.join(path.dirname(output), '.mxnb-sign-'));
  try {
    const signed = path.join(tmp, 'signed.aab');
    try {
      await run(
        jarsigner,
        [
          ...EN,
          '-keystore',
          keystore,
          '-storepass:env',
          ENV_KEYSTORE_PASS,
          '-keypass:env',
          ENV_KEY_PASS,
          '-signedjar',
          signed,
          input,
          alias,
        ],
        procOpts,
      );
    } catch (err) {
      const detail = (err.tail ?? []).find((l) => /jarsigner|exception|error/i.test(l)) ?? '';
      throw new SignError(`jarsigner (AAB) nie powiódł się: ${detail || err.message}`, { detail });
    }

    const v = await run(jarsigner, [...EN, '-verify', signed], {
      ...procOpts,
      allowedExitCodes: [0, 1],
    });
    const ver = parseJarsignerVerify(`${v.stdout}\n${v.stderr}`);
    if (v.code !== 0 || !ver.verified) {
      throw new SignError(`jarsigner -verify: podpis AAB niepoprawny – ${ver.reason}.`);
    }
    const pc = await run(
      jdkTool('keytool', javaHome, platform),
      [...EN, '-printcert', '-jarfile', signed],
      procOpts,
    );
    const sha256 = parsePrintcertSha256(`${pc.stdout}\n${pc.stderr}`);
    const expected = normalizeDigest(expectedSha256);
    if (expected && sha256 !== expected) {
      throw new SignError(
        `odcisk certyfikatu w AAB (${sha256}) różni się od certyfikatu keystore (${expected}).`,
      );
    }
    await rm(output, { force: true });
    await rename(signed, output);
    return { aab: output, certSha256: sha256 };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
