/**
 * Podpis APK (T2.4, D11): najnowsze build-tools z SDK, `zipalign -c -p 4` (wyrównanie tylko gdy trzeba),
 * `apksigner sign --ks-pass env: --key-pass env:` (hasła nigdy w linii poleceń), `apksigner verify --print-certs`.
 *
 * apksigner uruchamiany jako `java -jar <build-tools>/lib/apksigner.jar` – bez `apksigner.bat`, który na Windows
 * sam szuka Javy (PATH) i bywa wrażliwy na spacje w ścieżkach. Plik w `android/app/build/outputs` zostaje nietknięty;
 * podpisana kopia trafia do katalogu wynikowego.
 */
import { mkdir, mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { runProcess } from './process.js';
import { compareVersions } from './versions.js';
import { jdkTool } from './keystore.js';
import { ENV_KEY_PASS, ENV_KEYSTORE_PASS } from './signing.js';

/** Błąd podpisu/weryfikacji APK. */
export class SignError extends Error {
  constructor(message, { detail } = {}) {
    super(message);
    this.name = 'SignError';
    this.detail = detail;
  }
}

const isFile = async (p) => {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
};

/** Normalizacja odcisku: `CE:74:7e…` / `ce747e…` → `ce747e…`. */
export const normalizeDigest = (d) => (d ? d.replace(/[^0-9a-f]/gi, '').toLowerCase() : null);

/**
 * Najnowsze build-tools zawierające `zipalign` i `lib/apksigner.jar`. Wersje stabilne mają pierwszeństwo przed
 * `-rc` o tym samym numerze.
 * @returns {Promise<{dir: string, version: string, zipalign: string, apksignerJar: string}>}
 */
export async function findBuildTools(androidHome, { platform = process.platform } = {}) {
  const root = path.join(androidHome ?? '', 'build-tools');
  let names = [];
  try {
    names = await readdir(root);
  } catch {
    // brak katalogu – błąd niżej
  }
  const candidates = names
    .filter((n) => /^\d+(\.\d+)*(-rc\d+)?$/.test(n))
    .sort((a, b) => compareVersions(b, a) || Number(/-rc/.test(a)) - Number(/-rc/.test(b)));
  for (const version of candidates) {
    const dir = path.join(root, version);
    const zipalign = path.join(dir, platform === 'win32' ? 'zipalign.exe' : 'zipalign');
    const apksignerJar = path.join(dir, 'lib', 'apksigner.jar');
    if ((await isFile(zipalign)) && (await isFile(apksignerJar)))
      return { dir, version, zipalign, apksignerJar };
  }
  throw new SignError(
    `nie znaleziono Android build-tools z zipalign i apksigner w ${root}. ` +
      `Naprawa: sdkmanager "build-tools;37.0.0" (albo Android Studio → SDK Manager → SDK Tools).`,
  );
}

/**
 * Wynik `apksigner verify -v --print-certs`.
 * @returns {{verified: boolean, schemes: Record<string, boolean>, signers: number, sha256: string|null, dn: string|null}}
 */
export function parseApksignerVerify(output) {
  const schemes = {};
  for (const m of output.matchAll(/Verified using (v[\d.]+) scheme[^:]*:\s*(true|false)/g)) {
    schemes[m[1]] = m[2] === 'true';
  }
  return {
    verified: /^Verifies\s*$/m.test(output),
    schemes,
    signers: Number(/Number of signers:\s*(\d+)/.exec(output)?.[1] ?? 0),
    // build-tools 31: „Signer #1 certificate …”; nowsze z --min-sdk-version: „Signer (minSdkVersion=24, …) certificate …”
    // albo (37.0.0 na Windows, APK z v3): „V3.0 Signer: certificate …”
    sha256: normalizeDigest(
      (/^(?:V[\d.]+ )?Signer\b[^\r\n]*?certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/m.exec(
        output,
      ) ?? /certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/.exec(output))?.[1],
    ),
    dn: /^(?:V[\d.]+ )?Signer\b[^\r\n]*?certificate DN:\s*(.+)/m.exec(output)?.[1]?.trim() ?? null,
  };
}

/** Pierwsza sensowna linia błędu (wyjątek Javy / komunikat narzędzia). */
function errorDetail(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^Picked up /.test(l) && !/^at /.test(l));
  return lines.find((l) => /exception|error|failed|DOES NOT VERIFY/i.test(l)) ?? lines[0] ?? '';
}

/**
 * Podpisuje APK.
 * @param {{input: string, output: string, keystore: string, alias: string,
 *   secrets: import('./signing.js').SigningSecrets, javaHome?: string, androidHome: string,
 *   expectedSha256?: string|null, platform?: string, run?: typeof runProcess, signal?: AbortSignal,
 *   log?: (m: string, level?: string) => void}} opts
 */
export async function signApk({
  input,
  output,
  keystore,
  alias,
  secrets,
  javaHome,
  androidHome,
  expectedSha256,
  platform = process.platform,
  run = runProcess,
  signal,
  log = () => {},
}) {
  run ??= runProcess;
  platform ??= process.platform;
  const bt = await findBuildTools(androidHome, { platform });
  log(`build-tools ${bt.version}: ${bt.dir}`);
  const java = jdkTool('java', javaHome, platform);
  const procOpts = {
    env: secrets.env(),
    capture: true,
    timeoutMs: 10 * 60_000,
    signal,
  };
  await mkdir(path.dirname(output), { recursive: true });
  const tmp = await mkdtemp(path.join(path.dirname(output), '.mxnb-sign-'));
  try {
    // 1. wyrównanie – AGP zwykle już wyrównuje, wtedy plik nie jest przepisywany
    const check = await run(bt.zipalign, ['-c', '-p', '4', input], {
      ...procOpts,
      allowedExitCodes: [0, 1],
    });
    let src = input;
    let aligned = 'already';
    if (check.code !== 0) {
      src = path.join(tmp, 'aligned.apk');
      await run(bt.zipalign, ['-p', '-f', '4', input, src], procOpts);
      aligned = 'realigned';
      log('zipalign: wyrównano APK (-p 4)');
    }

    // 2. podpis (v2 + v3; v1 zbędny przy minSdk ≥ 24, v4 = osobny plik .idsig – niepotrzebny)
    const signed = path.join(tmp, 'signed.apk');
    try {
      await run(
        java,
        [
          '-jar',
          bt.apksignerJar,
          'sign',
          '--ks',
          keystore,
          '--ks-key-alias',
          alias,
          '--ks-pass',
          `env:${ENV_KEYSTORE_PASS}`,
          '--key-pass',
          `env:${ENV_KEY_PASS}`,
          '--v2-signing-enabled',
          'true',
          '--v3-signing-enabled',
          'true',
          '--v4-signing-enabled',
          'false',
          '--out',
          signed,
          src,
        ],
        procOpts,
      );
    } catch (err) {
      const detail = errorDetail((err.tail ?? []).join('\n'));
      throw new SignError(`apksigner sign nie powiódł się: ${detail || err.message}`, { detail });
    }

    // 3. weryfikacja: --min-sdk-version 24 → apksigner sprawdza i v2 (API 24–27), i v3 (API 28+)
    let verifyOut;
    try {
      const v = await run(
        java,
        [
          '-jar',
          bt.apksignerJar,
          'verify',
          '-v',
          '--print-certs',
          '--min-sdk-version',
          '24',
          signed,
        ],
        procOpts,
      );
      verifyOut = `${v.stdout}\n${v.stderr}`;
    } catch (err) {
      const detail = errorDetail((err.tail ?? []).join('\n'));
      throw new SignError(`apksigner verify: podpis niepoprawny – ${detail || err.message}`, {
        detail,
      });
    }
    const res = parseApksignerVerify(verifyOut);
    if (!res.verified || !res.schemes.v2 || !res.schemes.v3) {
      throw new SignError(
        `apksigner verify: oczekiwano podpisu v2 i v3, jest: ${
          Object.entries(res.schemes)
            .map(([k, v]) => `${k}=${v}`)
            .join(', ') || 'brak'
        }.`,
      );
    }
    const expected = normalizeDigest(expectedSha256);
    if (expected && !res.sha256) {
      const detail = verifyOut
        .split(/\r?\n/)
        .filter((l) => /signer|digest|DN:/i.test(l))
        .slice(0, 8)
        .join(' | ');
      throw new SignError(
        `apksigner verify: nie znaleziono odcisku SHA-256 certyfikatu w wyniku (${detail || 'brak linii Signer'}).`,
        { detail },
      );
    }
    if (expected && res.sha256 !== expected) {
      throw new SignError(
        `odcisk certyfikatu w APK (${res.sha256}) różni się od certyfikatu keystore (${expected}).`,
      );
    }
    await rm(output, { force: true });
    await rename(signed, output);
    return {
      apk: output,
      buildTools: bt.version,
      aligned,
      schemes: res.schemes,
      certSha256: res.sha256,
      certDn: res.dn,
    };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** Katalog wynikowy wersji: `<outputDir>/<appName>/<appVersion>-b<buildNumber>` (D11). */
export function distDir(config) {
  return path.join(
    config.outputDir,
    config.app.appName,
    `${config.app.appVersion}-b${config.app.buildNumber}`,
  );
}
