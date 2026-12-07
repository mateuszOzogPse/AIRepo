import path from 'node:path';
import { distDir, signApk, SignError } from './sign-apk.js';
import { signAab } from './sign-aab.js';

/**
 * Krok pipeline'u „sign”: podpis `releaseApk` (T2.4) i – przy `--aab` – `releaseAab` (T2.5) z kroku `gradle`
 * → `<dist>/release-signed.apk`, `<dist>/release-signed.aab`. Bez podpisu (decyzja z kroku `signing`) nic nie robi.
 */
export function createSignStep(config, deps = {}) {
  return {
    id: 'sign',
    title: 'Podpis APK/AAB',
    async run(ctx) {
      const decision = ctx.options?.signing;
      if (!decision?.sign) {
        ctx.log(`Podpis pominięty (${decision?.reason ?? 'brak decyzji o podpisie'}).`);
        return { signed: false };
      }
      const gradle = ctx.outputs?.gradle ?? {};
      if (!gradle.releaseApk)
        throw new SignError('brak releaseApk z kroku gradle – uruchom mxnb run --from gradle.');
      const env = deps.env ?? process.env;
      const pre = ctx.outputs?.preflight ?? {};
      const androidHome =
        pre.androidHome ?? config.androidHome ?? env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT;
      const javaHome = pre.javaHomeGradle ?? config.javaHome?.gradle ?? env.JAVA_HOME;
      const common = {
        keystore: decision.keystore,
        alias: decision.alias,
        secrets: decision.secrets,
        javaHome,
        expectedSha256: ctx.outputs?.signing?.certSha256,
        signal: ctx.signal,
        run: deps.run,
        platform: deps.platform,
      };
      const dir = distDir(config);

      ctx.progress?.({ message: 'APK: zipalign + apksigner…' });
      const apk = await signApk({
        ...common,
        input: gradle.releaseApk,
        output: path.join(dir, 'release-signed.apk'),
        androidHome,
        log: (m, level) => ctx.log(m, level),
      });
      ctx.log(
        `Podpisano: ${apk.apk} (v2+v3, certyfikat SHA-256 ${apk.certSha256}${apk.certDn ? `, ${apk.certDn}` : ''})`,
      );
      const result = { signed: true, ...apk };

      if (gradle.releaseAab) {
        ctx.progress?.({ message: 'AAB: jarsigner…' });
        const aab = await signAab({
          ...common,
          input: gradle.releaseAab,
          output: path.join(dir, 'release-signed.aab'),
        });
        ctx.log(`Podpisano: ${aab.aab} (jarsigner, jar verified, SHA-256 ${aab.certSha256})`);
        result.aab = aab.aab;
      }
      return result;
    },
  };
}
