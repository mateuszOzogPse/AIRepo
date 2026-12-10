import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Jimp, ResizeStrategy } from 'jimp';

const RES = (rel) => fileURLToPath(new URL(`../../resources/assets/${rel}`, import.meta.url));

/** Specyfikacja ikon i ekranów startowych (T0.2). */
export const ASSET_SPEC = JSON.parse(readFileSync(RES('spec.json'), 'utf8'));
/** Domyślne PNG Native Mobile Buildera (ikona Mendix, niebieski splash) – gdy nie podano własnych. */
export const DEFAULT_ICONS_DIR = RES('default/icons');
export const DEFAULT_SPLASH_DIR = RES('default/splashScreens');

/** Manifesty kopiowane bajtowo (jak w builderze). */
const MANIFESTS = [
  { from: 'icons.android.json', to: ['icons', 'android.json'] },
  { from: 'icons.ios.json', to: ['icons', 'ios.json'] },
  { from: 'splash.android.json', to: ['splashScreens', 'android.json'] },
  { from: 'splash.ios.json', to: ['splashScreens', 'ios.json'] },
];

const PNG_RGBA = 6;
const PNG_RGB = 2;

export class AssetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AssetError';
  }
}

async function readImage(file, what) {
  try {
    return await Jimp.read(file);
  } catch (err) {
    throw new AssetError(`Nie można odczytać obrazu (${what}) ${file}: ${err.message}`);
  }
}

/** Nakłada maskę koła o średnicy = bok obrazka, z wygładzaną krawędzią (supersampling 4×4). */
export function applyCircleMask(img) {
  const { width: w, height: h, data } = img.bitmap;
  const r = w / 2;
  const S = 4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let inside = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const dx = x + (sx + 0.5) / S - r;
          const dy = y + (sy + 0.5) / S - h / 2;
          if (dx * dx + dy * dy <= r * r) inside++;
        }
      }
      const i = (y * w + x) * 4 + 3;
      data[i] = Math.round((data[i] * inside) / (S * S));
      if (data[i] === 0) data[i - 3] = data[i - 2] = data[i - 1] = 0; // jak builder: RGB 0 poza kołem
    }
  }
  return img;
}

/** Spłaszcza przezroczystość na białe tło (iOS – App Store odrzuca ikony z kanałem alfa). */
function flatten(img) {
  const bg = new Jimp({ width: img.bitmap.width, height: img.bitmap.height, color: 0xffffffff });
  return bg.composite(img, 0, 0);
}

/** Generuje komplet ikon z jednego źródła (kwadrat ≥ 1024 px). */
export async function generateIcons(sourceFile, outDir) {
  const src = await readImage(sourceFile, 'ikona');
  const { width, height } = src.bitmap;
  const min = ASSET_SPEC.icons.source.minSize;
  if (width !== height || width < min) {
    throw new AssetError(
      `Ikona ${sourceFile} ma ${width}×${height} px – wymagany kwadrat co najmniej ${min}×${min} px (PNG).`,
    );
  }
  await mkdir(outDir, { recursive: true });
  const written = [];
  for (const f of ASSET_SPEC.icons.files) {
    let img = src.clone().resize({ w: f.px, h: f.px, mode: ResizeStrategy.BICUBIC });
    let colorType = PNG_RGBA;
    if (f.shape === 'circle') img = applyCircleMask(img);
    if (f.alpha === false) {
      img = flatten(img);
      colorType = PNG_RGB;
    }
    await writeFile(path.join(outDir, f.file), await img.getBuffer('image/png', { colorType }));
    written.push(f.file);
  }
  return written;
}

/** Generuje ekrany startowe z jednego obrazu (dopasowanie `cover`: wypełnienie z przycięciem, centrowane). */
export async function generateSplash(sourceFile, outDir) {
  const src = await readImage(sourceFile, 'ekran startowy');
  const { width, height } = src.bitmap;
  const { minWidth, minHeight } = ASSET_SPEC.splashScreens.source;
  if (width < minWidth || height < minHeight) {
    throw new AssetError(
      `Ekran startowy ${sourceFile} ma ${width}×${height} px – wymagane co najmniej ${minWidth}×${minHeight} px (pion, PNG).`,
    );
  }
  await mkdir(outDir, { recursive: true });
  const written = [];
  for (const f of ASSET_SPEC.splashScreens.files) {
    const img = flatten(
      src.clone().cover({ w: f.width, h: f.height, mode: ResizeStrategy.BICUBIC }),
    );
    await writeFile(
      path.join(outDir, f.file),
      await img.getBuffer('image/png', { colorType: PNG_RGB }),
    );
    written.push(f.file);
  }
  return written;
}

/** Tryb „gotowe PNG”: komplet plików wg specyfikacji, z kontrolą wymiarów. */
export async function copyReadyImages(srcDir, outDir, kind) {
  const files = kind === 'icons' ? ASSET_SPEC.icons.files : ASSET_SPEC.splashScreens.files;
  const missing = files.filter((f) => !existsSync(path.join(srcDir, f.file))).map((f) => f.file);
  if (missing.length) {
    throw new AssetError(
      `W katalogu ${srcDir} brakuje plików (${missing.length}): ${missing.join(', ')}`,
    );
  }
  const wrong = [];
  for (const f of files) {
    const { width, height } = (await readImage(path.join(srcDir, f.file), f.file)).bitmap;
    const w = f.px ?? f.width;
    const h = f.px ?? f.height;
    if (width !== w || height !== h)
      wrong.push(`${f.file}: ${width}×${height}, wymagane ${w}×${h}`);
  }
  if (wrong.length)
    throw new AssetError(`Złe wymiary obrazów w ${srcDir}:\n  - ${wrong.join('\n  - ')}`);
  await mkdir(outDir, { recursive: true });
  for (const f of files) await copyFile(path.join(srcDir, f.file), path.join(outDir, f.file));
  return files.map((f) => f.file);
}

/** Zapis manifestów `assets/{icons,splashScreens}/{android,ios}.json`. */
export async function writeManifests(assetsDir) {
  for (const m of MANIFESTS) {
    const dest = path.join(assetsDir, ...m.to);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, await readFile(RES(m.from)));
  }
}

/**
 * Przygotowuje `<workDir>/assets` (ikony, ekrany startowe, czcionki) wg `config.assets`.
 * Przygotowuje także `assets/firebase/google-services.json` (gdy `assets.firebaseAndroid`).
 * @returns {Promise<{icons: string, splash: string, fonts: string[], firebase: boolean}>} źródła (generated|ready|default)
 */
export async function prepareAssets(config) {
  const assetsDir = path.join(config.workDir, 'assets');
  const a = config.assets ?? {};
  for (const sub of ['icons', 'splashScreens', 'fonts', 'firebase']) {
    await rm(path.join(assetsDir, sub), { recursive: true, force: true });
  }
  const iconsDir = path.join(assetsDir, 'icons');
  const splashDir = path.join(assetsDir, 'splashScreens');
  let icons;
  if (a.icon) {
    await generateIcons(a.icon, iconsDir);
    icons = 'generated';
  } else {
    await copyReadyImages(a.iconsDir ?? DEFAULT_ICONS_DIR, iconsDir, 'icons');
    icons = a.iconsDir ? 'ready' : 'default';
  }
  let splash;
  if (a.splash) {
    await generateSplash(a.splash, splashDir);
    splash = 'generated';
  } else {
    await copyReadyImages(a.splashDir ?? DEFAULT_SPLASH_DIR, splashDir, 'splashScreens');
    splash = a.splashDir ? 'ready' : 'default';
  }
  await writeManifests(assetsDir);
  const fonts = [];
  for (const f of a.fonts ?? []) {
    if (!/\.(ttf|otf)$/i.test(f)) throw new AssetError(`Czcionka musi być .ttf lub .otf: ${f}`);
    await mkdir(path.join(assetsDir, 'fonts'), { recursive: true });
    await copyFile(f, path.join(assetsDir, 'fonts', path.basename(f)));
    fonts.push(path.basename(f));
  }
  // toolkit kopiuje assets/firebase/google-services.json → android/app/ (jak Native Mobile Builder)
  let firebase = false;
  if (a.firebaseAndroid) {
    await mkdir(path.join(assetsDir, 'firebase'), { recursive: true });
    await copyFile(a.firebaseAndroid, path.join(assetsDir, 'firebase', 'google-services.json'));
    firebase = true;
  }
  return { icons, splash, fonts, firebase };
}

const LABEL = { generated: 'wygenerowane', ready: 'gotowe PNG', default: 'domyślne buildera' };

/** Krok pipeline'u „assets”. */
export function createAssetsStep(config) {
  return {
    id: 'assets',
    title: 'Ikony, ekran startowy, czcionki',
    async run(ctx) {
      const res = await prepareAssets(config);
      ctx.log(
        `Ikony: ${LABEL[res.icons]}, ekran startowy: ${LABEL[res.splash]}, czcionki: ${res.fonts.length}` +
          (res.firebase ? ', Firebase (Android): google-services.json' : ''),
      );
      return res;
    },
  };
}
