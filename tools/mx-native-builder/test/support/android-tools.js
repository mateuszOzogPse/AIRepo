/**
 * Prawdziwe narzędzia do testów podpisu: JDK (keytool/jarsigner) z PATH i build-tools Androida
 * (`ANDROID_HOME` – na Windows z zainstalowanym SDK; w chmurze/Linux – pakiety `apksigner` i `zipalign`
 * z Debiana/Ubuntu ułożone w strukturę build-tools). Brak narzędzi → testy pomijane.
 */
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, symlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { findBuildTools } from '../../src/core/sign-apk.js';

const runs = (cmd) => spawnSync(cmd, ['-help'], { stdio: 'ignore' }).error === undefined;

export const hasJdk = runs('keytool') && runs('jarsigner');

/** Tworzy keystore testowy (JKS – pozwala na różne hasła keystore i klucza). */
export function createTestKeystore(
  file,
  { storePass, keyPass = storePass, alias = 'app', dname = 'CN=mxnb test' },
) {
  const r = spawnSync(
    'keytool',
    [
      '-J-Duser.language=en',
      '-genkeypair',
      '-keystore',
      file,
      '-storetype',
      'JKS',
      '-alias',
      alias,
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '10000',
      '-dname',
      dname,
      '-storepass:env',
      'T_KS',
      '-keypass:env',
      'T_KP',
    ],
    { env: { ...process.env, T_KS: storePass, T_KP: keyPass }, encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`keytool -genkeypair: ${r.stderr}`);
}

/**
 * Katalog „Android SDK” z build-tools do testów albo null.
 * @param {string} scratch katalog, w którym można zbudować atrapę SDK z narzędzi systemowych
 */
export async function testAndroidHome(scratch) {
  for (const home of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean)) {
    try {
      await findBuildTools(home);
      return home;
    } catch {
      // brak build-tools – sprawdź dalej
    }
  }
  const jar = '/usr/share/java/apksigner.jar';
  const zipalign = '/usr/bin/zipalign';
  if (process.platform === 'win32' || !existsSync(jar) || !existsSync(zipalign) || !hasJdk)
    return null;
  const bt = path.join(scratch, 'sdk', 'build-tools', '37.0.0');
  await mkdir(path.join(bt, 'lib'), { recursive: true });
  await copyFile(jar, path.join(bt, 'lib', 'apksigner.jar'));
  await symlink(zipalign, path.join(bt, 'zipalign'));
  return path.join(scratch, 'sdk');
}
