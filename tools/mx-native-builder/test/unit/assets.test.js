import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, readdir, mkdir, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { Jimp } from 'jimp';
import {
  prepareAssets,
  generateIcons,
  generateSplash,
  copyReadyImages,
  ASSET_SPEC,
  createAssetsStep,
} from '../../src/core/assets.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const GOLDEN = here('../golden/AIAppMobile/');
const GOLDEN_ICON = path.join(GOLDEN, 'assets/icons/appstore@1x.png');
const GOLDEN_SPLASH = path.join(GOLDEN, 'assets/splashScreens/drawable-xxhdpi-splash.png');

let tmp;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb assets '));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

/** PNG: kolor zależny od położenia (lewo czerwony, prawo niebieski) z przezroczystym pasem u góry. */
async function makePng(file, w, h, { transparentTop = 0 } = {}) {
  const img = new Jimp({ width: w, height: h, color: 0x000000ff });
  img.scan(0, 0, w, h, (x, y, idx) => {
    const d = img.bitmap.data;
    d[idx] = x < w / 2 ? 255 : 0;
    d[idx + 1] = 0;
    d[idx + 2] = x < w / 2 ? 0 : 255;
    d[idx + 3] = y < transparentTop ? 0 : 255;
  });
  await writeFile(file, await img.getBuffer('image/png'));
  return file;
}

// typ koloru PNG z nagłówka IHDR (bajt 25): 2 = RGB, 6 = RGBA
const colorType = async (f) => (await readFile(f))[25];

test('domyślne zasoby (bez icon/splash) = golden bajtowo, łącznie z manifestami', async () => {
  const workDir = path.join(tmp, 'w');
  const res = await prepareAssets({ workDir, assets: { fonts: [] } });
  assert.deepEqual(res, { icons: 'default', splash: 'default', fonts: [], firebase: false });
  for (const sub of ['icons', 'splashScreens']) {
    const files = (await readdir(path.join(GOLDEN, 'assets', sub))).sort();
    assert.deepEqual((await readdir(path.join(workDir, 'assets', sub))).sort(), files);
    for (const f of files) {
      assert.ok(
        (await readFile(path.join(workDir, 'assets', sub, f))).equals(
          await readFile(path.join(GOLDEN, 'assets', sub, f)),
        ),
        `${sub}/${f}`,
      );
    }
  }
  assert.equal(existsSync(path.join(workDir, 'assets', 'fonts')), false);
});

test('generowanie ikon: wymiary = spec, iOS RGB bez alfy, _round z maską koła, square nieprzezroczyste', async () => {
  const src = await makePng(path.join(tmp, 'icon.png'), 1024, 1024, { transparentTop: 100 });
  const out = path.join(tmp, 'icons');
  const files = await generateIcons(src, out);
  assert.equal(files.length, ASSET_SPEC.icons.files.length);
  for (const f of ASSET_SPEC.icons.files) {
    const img = await Jimp.read(path.join(out, f.file));
    assert.equal(img.bitmap.width, f.px, f.file);
    assert.equal(img.bitmap.height, f.px, f.file);
    assert.equal(await colorType(path.join(out, f.file)), f.alpha === false ? 2 : 6, f.file);
  }
  const round = await Jimp.read(path.join(out, 'mipmap-xxxhdpi-ic_launcher_round.png'));
  const alpha = (img, x, y) => img.bitmap.data[(y * img.bitmap.width + x) * 4 + 3];
  assert.equal(alpha(round, 0, 191), 0, 'róg przezroczysty');
  assert.equal(alpha(round, 96, 150), 255, 'środek nieprzezroczysty');
  let partial = 0;
  for (let i = 3; i < round.bitmap.data.length; i += 4) {
    if (round.bitmap.data[i] > 0 && round.bitmap.data[i] < 255) partial++;
  }
  assert.ok(partial > 100, `krawędź wygładzona (${partial} pikseli półprzezroczystych)`);
  const square = await Jimp.read(path.join(out, 'mipmap-xxxhdpi-ic_launcher.png'));
  assert.equal(alpha(square, 0, 191), 255);
  // iOS: przezroczysty pas spłaszczony na białe tło
  const ios = await Jimp.read(path.join(out, 'appstore@1x.png'));
  assert.deepEqual([...ios.bitmap.data.subarray(0, 3)], [255, 255, 255]);
});

test('ikona z golden przeskalowana ≈ ikony buildera (średnia różnica < 2/255)', async () => {
  const out = path.join(tmp, 'icons');
  await generateIcons(GOLDEN_ICON, out);
  for (const f of [
    'app@2x.png',
    'mipmap-xxxhdpi-ic_launcher.png',
    'mipmap-mdpi-ic_launcher_round.png',
  ]) {
    const a = (await Jimp.read(path.join(out, f))).bitmap.data;
    const b = (await Jimp.read(path.join(GOLDEN, 'assets/icons', f))).bitmap.data;
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    assert.ok(sum / a.length < 2, `${f}: ${sum / a.length}`);
  }
});

test('splash cover: wymiary = spec, przycięcie centrowane', async () => {
  const src = await makePng(path.join(tmp, 's.png'), 2000, 2562);
  const out = path.join(tmp, 'splash');
  await generateSplash(src, out);
  for (const f of ASSET_SPEC.splashScreens.files) {
    const img = await Jimp.read(path.join(out, f.file));
    assert.deepEqual([img.bitmap.width, img.bitmap.height], [f.width, f.height], f.file);
    assert.equal(await colorType(path.join(out, f.file)), 2);
  }
  // podział czerwony/niebieski pozostaje na środku po przycięciu
  const img = await Jimp.read(path.join(out, 'drawable-hdpi-splash.png'));
  const px = (x) => img.bitmap.data[(640 * img.bitmap.width + x) * 4];
  assert.equal(px(350), 255);
  assert.equal(px(370), 0);
  await generateSplash(GOLDEN_SPLASH, path.join(tmp, 's2'));
});

test('źródła niekwadratowe / za małe → komunikat z wymaganym rozmiarem', async () => {
  await assert.rejects(
    generateIcons(await makePng(path.join(tmp, 'a.png'), 1024, 1000), tmp),
    /1024×1000 px – wymagany kwadrat co najmniej 1024×1024/,
  );
  await assert.rejects(
    generateIcons(await makePng(path.join(tmp, 'b.png'), 512, 512), tmp),
    /co najmniej 1024×1024/,
  );
  await assert.rejects(
    generateSplash(await makePng(path.join(tmp, 'c.png'), 1080, 1920), tmp),
    /1080×1920 px – wymagane co najmniej 1440×2562/,
  );
  await writeFile(path.join(tmp, 'zly.png'), 'to nie png');
  await assert.rejects(generateIcons(path.join(tmp, 'zly.png'), tmp), /Nie można odczytać obrazu/);
});

test('tryb gotowych PNG: brak plików i złe wymiary → błąd; komplet → kopia', async () => {
  const dir = path.join(tmp, 'ready');
  await cp(path.join(GOLDEN, 'assets/icons'), dir, { recursive: true });
  const res = await prepareAssets({
    workDir: path.join(tmp, 'w'),
    assets: { iconsDir: dir, fonts: [] },
  });
  assert.equal(res.icons, 'ready');
  await rm(path.join(dir, 'app@3x.png'));
  await assert.rejects(
    copyReadyImages(dir, path.join(tmp, 'o'), 'icons'),
    /brakuje plików \(1\): app@3x\.png/,
  );
  await makePng(path.join(dir, 'app@3x.png'), 100, 100);
  await assert.rejects(
    copyReadyImages(dir, path.join(tmp, 'o'), 'icons'),
    /app@3x\.png: 100×100, wymagane 180×180/,
  );
});

test('czcionki → assets/fonts; krok assets', async () => {
  const font = path.join(tmp, 'Moja Czcionka.ttf');
  await writeFile(font, 'font');
  await mkdir(path.join(tmp, 'w'), { recursive: true });
  const step = createAssetsStep({
    workDir: path.join(tmp, 'w'),
    assets: { icon: GOLDEN_ICON, fonts: [font] },
  });
  const logs = [];
  const out = await step.run({ log: (m) => logs.push(m) });
  assert.deepEqual(out, {
    icons: 'generated',
    splash: 'default',
    fonts: ['Moja Czcionka.ttf'],
    firebase: false,
  });
  assert.equal(
    await readFile(path.join(tmp, 'w', 'assets', 'fonts', 'Moja Czcionka.ttf'), 'utf8'),
    'font',
  );
  assert.match(logs[0], /Ikony: wygenerowane, ekran startowy: domyślne buildera, czcionki: 1/);
});

test('Firebase (Android): google-services.json → assets/firebase; bez pliku katalog usunięty', async () => {
  const gs = path.join(tmp, 'moj-google-services.json');
  await writeFile(gs, '{"client":[]}');
  const workDir = path.join(tmp, 'w');
  await mkdir(workDir, { recursive: true });
  const step = createAssetsStep({ workDir, assets: { fonts: [], firebaseAndroid: gs } });
  const logs = [];
  const out = await step.run({ log: (m) => logs.push(m) });
  assert.equal(out.firebase, true);
  const dest = path.join(workDir, 'assets', 'firebase', 'google-services.json');
  assert.equal(await readFile(dest, 'utf8'), '{"client":[]}');
  assert.match(logs[0], /Firebase \(Android\): google-services\.json/);
  // kolejny build bez Firebase – stary plik nie może zostać
  const res = await prepareAssets({ workDir, assets: { fonts: [] } });
  assert.equal(res.firebase, false);
  assert.equal(existsSync(path.join(workDir, 'assets', 'firebase')), false);
});
