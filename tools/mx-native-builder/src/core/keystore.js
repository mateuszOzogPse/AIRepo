/**
 * Wczesna weryfikacja keystore (T2.3) – w kroku `signing`, przed MxBuild i Gradle.
 *
 * 1. `keytool -list -alias <alias> -storepass:env MXNB_KEYSTORE_PASS` – plik, hasło keystore, alias, typ wpisu,
 *    odcisk SHA-256 certyfikatu (do porównania po podpisie APK – T2.4).
 * 2. `jarsigner -storepass:env … -keypass:env MXNB_KEY_PASS` na tymczasowym, minimalnym pliku JAR – hasło klucza
 *    (keytool -list go nie sprawdza).
 *
 * Hasła trafiają do procesów wyłącznie przez zmienne środowiskowe (`:env`), nigdy w linii poleceń.
 * Narzędzia uruchamiane z `-J-Duser.language=en`, żeby komunikaty dało się rozpoznać niezależnie od języka systemu.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { runProcess } from './process.js';
import { ENV_KEY_PASS, ENV_KEYSTORE_PASS } from './signing.js';

const EN = ['-J-Duser.language=en', '-J-Duser.country=US'];

/** Błąd weryfikacji keystore; `code` rozróżnia przyczynę. */
export class KeystoreError extends Error {
  constructor(code, message, { detail } = {}) {
    super(message);
    this.name = 'KeystoreError';
    this.code = code;
    this.detail = detail;
  }
}

/** Ścieżka do narzędzia JDK (`keytool`, `jarsigner`): `<javaHome>/bin/<nazwa>[.exe]` albo nazwa z PATH. */
export function jdkTool(name, javaHome, platform = process.platform) {
  if (!javaHome) return name;
  const P = platform === 'win32' ? path.win32 : path.posix;
  return P.join(javaHome, 'bin', platform === 'win32' ? `${name}.exe` : name);
}

/** Minimalny plik ZIP/JAR z jednym plikiem (bez kompresji) – do próbnego podpisu. */
export function minimalJar() {
  const name = Buffer.from('mxnb-keystore-check.txt');
  const data = Buffer.from('mx-native-builder\n');
  const crc = zlib.crc32(data);
  const DOS_DATE = 0x21; // 1980-01-01
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(DOS_DATE, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const cdOffset = local.length + name.length + data.length;
  const cdSize = central.length + name.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(cdSize, 12);
  end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}

/** Linia z błędem narzędzia (bez szumu „Picked up JAVA_TOOL_OPTIONS”). */
function errorLine(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^Picked up /.test(l));
  return lines.find((l) => /error|exception|jarsigner:/i.test(l)) ?? lines[0] ?? '';
}

/**
 * Klasyfikacja wyniku `keytool -list -alias`.
 * @returns {{entryType: string, sha256: string|null}}
 */
export function parseKeytoolList(code, output, { keystore, alias }) {
  if (code === 0) {
    const entry = /,\s*(PrivateKeyEntry|trustedCertEntry|SecretKeyEntry)\s*,?/i.exec(output);
    const sha = /\(SHA-256\):\s*([0-9A-F:]+)/i.exec(output);
    const entryType = entry?.[1] ?? 'unknown';
    if (!/^PrivateKeyEntry$/i.test(entryType) && entryType !== 'unknown') {
      throw new KeystoreError(
        'NOT_PRIVATE_KEY',
        `alias „${alias}” w ${keystore} nie jest kluczem prywatnym (typ: ${entryType}) – nie można nim podpisać. ` +
          `Sprawdź listę: keytool -list -keystore "${keystore}"`,
      );
    }
    return { entryType, sha256: sha ? sha[1].toUpperCase() : null };
  }
  const line = errorLine(output);
  if (/password was incorrect|keystore was tampered/i.test(output)) {
    throw new KeystoreError(
      'BAD_STOREPASS',
      `nieprawidłowe hasło keystore ${keystore} (${ENV_KEYSTORE_PASS}).`,
      { detail: line },
    );
  }
  if (/Alias <.*> does not exist/i.test(output)) {
    throw new KeystoreError(
      'BAD_ALIAS',
      `w ${keystore} nie ma aliasu „${alias}”. Sprawdź signing.alias; lista aliasów: ` +
        `keytool -list -keystore "${keystore}"`,
      { detail: line },
    );
  }
  if (/Unrecognized keystore format|Invalid keystore format|not a keystore/i.test(output)) {
    throw new KeystoreError(
      'NOT_KEYSTORE',
      `plik ${keystore} nie jest keystore (JKS/PKCS12) albo jest uszkodzony.`,
      { detail: line },
    );
  }
  throw new KeystoreError('KEYTOOL_FAILED', `keytool zakończył się błędem: ${line}`, {
    detail: line,
  });
}

/** Klasyfikacja wyniku próbnego `jarsigner`. */
export function parseJarsigner(code, output, { alias }) {
  if (code === 0 && /jar signed/i.test(output)) return;
  const line = errorLine(output);
  if (
    /not a private key|UnrecoverableKey|Cannot recover key|Get Key failed|password/i.test(output)
  ) {
    throw new KeystoreError(
      'BAD_KEYPASS',
      `nieprawidłowe hasło klucza „${alias}” (${ENV_KEY_PASS}; gdy nieustawione – używane jest hasło keystore).`,
      { detail: line },
    );
  }
  throw new KeystoreError('JARSIGNER_FAILED', `próbny podpis jarsigner nie powiódł się: ${line}`, {
    detail: line,
  });
}

/**
 * Weryfikuje keystore, alias, hasło keystore i hasło klucza.
 * @param {{keystore: string, alias: string, secrets: import('./signing.js').SigningSecrets,
 *   javaHome?: string, platform?: string, run?: typeof runProcess, isFile?: (p: string) => boolean,
 *   tmpDir?: string, signal?: AbortSignal}} opts
 * @returns {Promise<{sha256: string|null, entryType: string, keytool: string}>}
 */
export async function verifyKeystore({
  keystore,
  alias,
  secrets,
  javaHome,
  platform = process.platform,
  run = runProcess,
  isFile = (p) => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false,
  tmpDir = os.tmpdir(),
  signal,
}) {
  if (!isFile(keystore)) {
    throw new KeystoreError(
      'NO_FILE',
      `nie znaleziono pliku keystore: ${keystore}. Sprawdź signing.keystore w build-config.json.`,
    );
  }
  const env = secrets.env();
  const procOpts = { env, capture: true, allowedExitCodes: [0, 1], timeoutMs: 60_000, signal };
  const keytool = jdkTool('keytool', javaHome, platform);
  const list = await run(
    keytool,
    [...EN, '-list', '-keystore', keystore, '-alias', alias, '-storepass:env', ENV_KEYSTORE_PASS],
    procOpts,
  );
  const info = parseKeytoolList(list.code, `${list.stdout}\n${list.stderr}`, { keystore, alias });

  const dir = await mkdtemp(path.join(tmpDir, 'mxnb-ks-'));
  try {
    const unsigned = path.join(dir, 'check.jar');
    await writeFile(unsigned, minimalJar());
    const signed = await run(
      jdkTool('jarsigner', javaHome, platform),
      [
        ...EN,
        '-keystore',
        keystore,
        '-storepass:env',
        ENV_KEYSTORE_PASS,
        '-keypass:env',
        ENV_KEY_PASS,
        '-signedjar',
        path.join(dir, 'check-signed.jar'),
        unsigned,
        alias,
      ],
      procOpts,
    );
    parseJarsigner(signed.code, `${signed.stdout}\n${signed.stderr}`, { alias });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return { ...info, keytool };
}

/**
 * Funkcja `verify` dla kroku `signing`: JDK z wyniku preflight (JDK dla Gradle), potem konfiguracja, JAVA_HOME.
 */
export function createKeystoreVerifier(config, deps = {}) {
  return async (decision, ctx) => {
    const javaHome =
      ctx.outputs?.preflight?.javaHomeGradle ??
      config.javaHome?.gradle ??
      (deps.env ?? process.env).JAVA_HOME;
    ctx.progress?.({ message: 'Sprawdzanie keystore (keytool, jarsigner)…' });
    const res = await verifyKeystore({
      keystore: decision.keystore,
      alias: decision.alias,
      secrets: decision.secrets,
      javaHome,
      signal: ctx.signal,
      ...deps,
    });
    ctx.log(
      `Keystore OK: alias „${decision.alias}”, hasła poprawne` +
        (res.sha256 ? `, certyfikat SHA-256 ${res.sha256}` : ''),
    );
    return { keystoreVerified: true, certSha256: res.sha256 };
  };
}
