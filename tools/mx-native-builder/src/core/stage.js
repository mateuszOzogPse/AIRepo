// T3.8 (D28) – build przyrostowy, wariant C: projekt natywny powstaje w katalogu pośrednim
// `<workDir>/.mxnb/stage`, a krok `sync` przenosi do `workDir` tylko pliki nowe i zmienione oraz usuwa te,
// których już nie ma. Katalogi Gradle (android/app/build, .cxx, .gradle …) i niezmienione pliki zostają
// nietknięte (także ich daty modyfikacji), więc Gradle i CMake budują tylko to, co się zmieniło.
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rm,
  rename,
  rmdir,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { STATE_DIR } from './pipeline.js';
import { toolVersion } from './version.js';

export const STAGE_DIR = 'stage';
export const SYNC_FILE = 'sync.json';
/** Wpisy katalogu roboczego, których synchronizacja nigdy nie dotyka. */
export const SYNC_PRESERVED = ['.mxnb', 'node_modules'];
const SYNC_VERSION = 1;
/** Ile nazw plików pokazać w logu (pełna liczba zawsze). */
const LOG_LIMIT = 20;
/** Ile nazw zmienionych plików zapisać w raporcie. */
const CHANGED_FILES_LIMIT = 500;

export class SyncError extends Error {
  constructor(message, opts) {
    super(message, opts);
    this.name = 'SyncError';
  }
}

/** Katalog pośredni projektu natywnego. */
export const stageDir = (workDir) => path.join(workDir, STATE_DIR, STAGE_DIR);

const exists = (p) =>
  lstat(p).then(
    () => true,
    (err) => {
      if (err.code === 'ENOENT') return false;
      throw err;
    },
  );

/**
 * Zmiana nazwy z ponowieniami – na Windows antywirus lub indeksowanie potrafi chwilowo blokować katalog
 * (EPERM/EBUSY/EACCES).
 */
async function renameRetry(from, to, { retries = 5, delayMs = 500 } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await rename(from, to);
    } catch (err) {
      if (i >= retries || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
    }
  }
}

/**
 * `node_modules` mieszka w `workDir` (tam szuka go Gradle). npm nie pracuje na dowiązaniu (zastępuje je
 * zwykłym katalogiem), więc na czas kroku configure katalog jest przenoszony do `stage` – zmiana nazwy
 * w obrębie jednego dysku, natychmiastowa – i potem wraca.
 */
export async function moveNodeModulesToStage(workDir) {
  const inWork = path.join(workDir, 'node_modules');
  const inStage = path.join(stageDir(workDir), 'node_modules');
  if (await exists(inWork)) {
    // pozostałość w stage (przerwane uruchomienie, gdy w workDir też jest kopia) – nieaktualna
    if (await exists(inStage)) await rm(inStage, { recursive: true, force: true, maxRetries: 3 });
    await renameRetry(inWork, inStage);
  }
  // brak w workDir: pierwszy build (npm utworzy) albo przerwane uruchomienie – pakiety już są w stage
}

/** Przywraca `node_modules` do `workDir` (po configure, także po błędzie i po przerwanym uruchomieniu). */
export async function restoreNodeModules(workDir) {
  const inWork = path.join(workDir, 'node_modules');
  const inStage = path.join(stageDir(workDir), 'node_modules');
  if (!(await exists(inStage))) return;
  if (await exists(inWork)) await rm(inWork, { recursive: true, force: true, maxRetries: 3 });
  await renameRetry(inStage, inWork);
}

/** Lista plików (ścieżki względne z `/`) pod `root`, bez wpisów najwyższego poziomu z `skipTop`. */
export async function listFiles(root, { skipTop = [] } = {}) {
  const out = [];
  async function walk(dir, rel) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') return;
      throw err;
    }
    for (const e of entries) {
      if (!rel && skipTop.includes(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(dir, e.name), r);
      else if (e.isFile()) out.push(r);
      else if (e.isSymbolicLink())
        throw new SyncError(
          `dowiązanie symboliczne w projekcie natywnym nie jest obsługiwane: ${r}`,
        );
    }
  }
  await walk(root, '');
  return out.sort();
}

async function sameContent(a, b) {
  let sa, sb;
  try {
    [sa, sb] = await Promise.all([lstat(a), lstat(b)]);
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
  if (!sb.isFile()) return false;
  const pbx = a.endsWith('.pbxproj');
  if (!pbx && sa.size !== sb.size) return false;
  const [ba, bb] = await Promise.all([readFile(a), readFile(b)]);
  if (ba.equals(bb)) return true;
  // iOS: toolkit przy każdym generowaniu nadaje nowe losowe identyfikatory obiektów – to nie jest zmiana
  return pbx && normalizePbxproj(ba.toString('utf8')) === normalizePbxproj(bb.toString('utf8'));
}

/** `project.pbxproj` z identyfikatorami (24 znaki hex) zamienionymi na kolejne numery wystąpień. */
export function normalizePbxproj(text) {
  const ids = new Map();
  return text.replace(/\b[0-9A-F]{24}\b/g, (id) => {
    if (!ids.has(id)) ids.set(id, `ID${ids.size + 1}`);
    return ids.get(id);
  });
}

async function readManifest(workDir) {
  try {
    const m = JSON.parse(await readFile(path.join(workDir, STATE_DIR, SYNC_FILE), 'utf8'));
    return m?.version === SYNC_VERSION && Array.isArray(m.files) ? m : null;
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return null;
    throw err;
  }
}

/** Usuwa puste katalogi od `dir` w górę (do `root` wyłącznie). */
async function pruneEmpty(root, dir) {
  while (path.relative(root, dir) && !path.relative(root, dir).startsWith('..')) {
    try {
      await rmdir(dir);
    } catch {
      return;
    }
    dir = path.dirname(dir);
  }
}

/**
 * Przenosi projekt z `stage` do `workDir`.
 * - pełne odtworzenie (brak `sync.json`, inny odcisk generatora albo `full`): wszystko w `workDir` poza
 *   `.mxnb` i `node_modules` jest usuwane (także wyniki Gradle), potem kopiowane z `stage`;
 * - przyrostowo: kopiowane tylko pliki nowe i o innej zawartości; usuwane pliki z poprzedniej synchronizacji,
 *   których nie ma w `stage`; pliki spoza poprzedniej synchronizacji (wyniki Gradle, cache) zostają.
 * @returns {Promise<{mode: 'full'|'incremental', reason?: string, added: string[], changed: string[],
 *   removed: string[], unchanged: number}>}
 */
export async function syncProject(workDir, { fingerprint, full = false } = {}) {
  const stage = stageDir(workDir);
  const files = await listFiles(stage, { skipTop: SYNC_PRESERVED });
  if (!files.length)
    throw new SyncError(`katalog pośredni ${stage} jest pusty – uruchom mxnb run bez --from.`);
  const manifest = await readManifest(workDir);
  let reason = null;
  if (full) reason = 'wymuszone';
  else if (!manifest) reason = 'pierwsza synchronizacja';
  else if (JSON.stringify(manifest.fingerprint) !== JSON.stringify(fingerprint))
    reason = 'zmiana wersji szablonu lub mxnb';

  const res = {
    mode: reason ? 'full' : 'incremental',
    added: [],
    changed: [],
    removed: [],
    unchanged: 0,
  };
  if (reason) {
    res.reason = reason;
    await mkdir(workDir, { recursive: true });
    for (const entry of await readdir(workDir)) {
      if (!SYNC_PRESERVED.includes(entry))
        await rm(path.join(workDir, entry), { recursive: true, force: true, maxRetries: 3 });
    }
  }
  for (const rel of files) {
    const src = path.join(stage, rel);
    const dest = path.join(workDir, rel);
    if (!reason && (await sameContent(src, dest))) {
      res.unchanged++;
      continue;
    }
    let existed = false;
    try {
      const st = await lstat(dest);
      existed = true;
      if (!st.isFile()) await rm(dest, { recursive: true, force: true, maxRetries: 3 });
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    await mkdir(path.dirname(dest), { recursive: true });
    await copyFile(src, dest);
    (existed && !reason ? res.changed : res.added).push(rel);
  }
  if (!reason) {
    const now = new Set(files);
    for (const rel of manifest.files) {
      if (now.has(rel) || SYNC_PRESERVED.includes(rel.split('/')[0])) continue;
      const dest = path.join(workDir, rel);
      try {
        await rm(dest, { force: true });
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
      res.removed.push(rel);
      await pruneEmpty(workDir, path.dirname(dest));
    }
  }
  await mkdir(path.join(workDir, STATE_DIR), { recursive: true });
  await writeFile(
    path.join(workDir, STATE_DIR, SYNC_FILE),
    JSON.stringify({ version: SYNC_VERSION, fingerprint, files }, null, 1) + '\n',
    'utf8',
  );
  return res;
}

/** Odcisk generatora: inna wersja szablonu albo mxnb → pełne odtworzenie (bez starych wyników Gradle). */
export function generatorFingerprint(outputs, { version = toolVersion() } = {}) {
  return { template: outputs?.template?.templateVersion ?? null, mxnb: version };
}

/** Krok pipeline'u „sync” (po configure, przed gradle). */
export function createSyncStep(config, deps = {}) {
  return {
    id: 'sync',
    title: 'Aktualizacja projektu natywnego (tylko zmienione pliki)',
    async run(ctx) {
      await restoreNodeModules(config.workDir);
      const res = await syncProject(config.workDir, {
        fingerprint: generatorFingerprint(ctx.outputs, deps),
        full: deps.full,
      });
      if (res.mode === 'full') {
        ctx.log(`Pełne odtworzenie projektu (${res.reason}): ${res.added.length} plików.`);
      } else {
        const n = res.added.length + res.changed.length + res.removed.length;
        ctx.log(
          n
            ? `Zmienione pliki: ${res.changed.length}, nowe: ${res.added.length}, usunięte: ${res.removed.length} (bez zmian: ${res.unchanged}). Wyniki Gradle zachowane.`
            : `Projekt bez zmian (${res.unchanged} plików). Wyniki Gradle zachowane.`,
        );
        const list = [
          ...res.changed.map((f) => `~ ${f}`),
          ...res.added.map((f) => `+ ${f}`),
          ...res.removed.map((f) => `- ${f}`),
        ];
        for (const line of list.slice(0, LOG_LIMIT)) ctx.log(`  ${line}`);
        if (list.length > LOG_LIMIT)
          ctx.log(`  … i ${list.length - LOG_LIMIT} więcej (pełna lista w build.log)`);
        for (const line of list.slice(LOG_LIMIT)) ctx.log(`  ${line}`, 'debug');
      }
      return {
        mode: res.mode,
        ...(res.reason ? { reason: res.reason } : {}),
        added: res.added.length,
        changed: res.changed.length,
        removed: res.removed.length,
        unchanged: res.unchanged,
        changedFiles:
          res.mode === 'incremental'
            ? [...res.changed, ...res.added, ...res.removed].slice(0, CHANGED_FILES_LIMIT)
            : [],
      };
    },
  };
}

/**
 * Kroki generowania (template … configure) pracują w katalogu pośrednim: dostają kopię konfiguracji
 * z `workDir` = `stage`. Configure dostaje na czas działania `node_modules` (przeniesione z `workDir`);
 * kroki po template wymagają istniejącego `stage` (wznowienie `--from` po aktualizacji mxnb do wersji z T3.8).
 */
export function inStage(step, config) {
  return {
    ...step,
    async run(ctx) {
      const stage = stageDir(config.workDir);
      if (step.id === 'template') {
        await restoreNodeModules(config.workDir);
        await mkdir(stage, { recursive: true });
      } else if (!(await exists(path.join(stage, 'package.json')))) {
        throw new SyncError(
          `brak katalogu pośredniego ${stage} (pierwszy build po aktualizacji mxnb albo po jego usunięciu) – uruchom mxnb run bez --from.`,
        );
      }
      if (step.id !== 'configure') return step.run({ ...ctx, workDir: stage });
      await moveNodeModulesToStage(config.workDir);
      try {
        return await step.run({ ...ctx, workDir: stage });
      } finally {
        await restoreNodeModules(config.workDir);
      }
    },
  };
}
