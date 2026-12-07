import { createWriteStream, readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline as streamPipeline } from 'node:stream/promises';
import * as tar from 'tar';
import { compareVersions, parseVersion } from './versions.js';
import { readMendixVersion } from './mendix-project.js';
import { runProcess } from './process.js';

export const TEMPLATE_OWNER = 'mendix';
export const TEMPLATE_REPO = 'native-template';
const REPO_URL = `https://github.com/${TEMPLATE_OWNER}/${TEMPLATE_REPO}`;
const API_RELEASES = `https://api.github.com/repos/${TEMPLATE_OWNER}/${TEMPLATE_REPO}/releases`;
const RAW_MENDIX_VERSION = `https://raw.githubusercontent.com/${TEMPLATE_OWNER}/${TEMPLATE_REPO}/master/mendix_version.json`;
export const tarballUrl = (tag) =>
  `https://codeload.github.com/${TEMPLATE_OWNER}/${TEMPLATE_REPO}/tar.gz/refs/tags/${tag}`;

/** Wbudowana kopia `mendix_version.json` (z v21.0.1) – używana, gdy nie da się pobrać aktualnej. */
export const BUNDLED_MENDIX_VERSION = JSON.parse(
  readFileSync(new URL('../../resources/mendix_version.json', import.meta.url), 'utf8'),
);

/** Pola wydania zapisywane w `.mx/releases_list.json` (jak Native Mobile Builder). */
export const RELEASE_FIELDS = [
  'id',
  'tag_name',
  'name',
  'draft',
  'prerelease',
  'body',
  'created_at',
  'published_at',
  'tarball_url',
  'zipball_url',
];

const CACHE_TTL_MS = 60 * 60 * 1000;
const USER_AGENT = 'mx-native-builder';
/** Katalogi zachowywane przy ponownym rozpakowaniu szablonu do workDir. */
export const PRESERVED_ENTRIES = ['.mxnb', 'node_modules'];
/** Elementy szablonu usuwane po rozpakowaniu (jak Native Mobile Builder – brak ich w wyniku buildera). */
export const REMOVED_TEMPLATE_ENTRIES = ['.github'];

export class TemplateError extends Error {
  constructor(message, opts) {
    super(message, opts);
    this.name = 'TemplateError';
  }
}

// ---------------------------------------------------------------- zakresy wersji

/** Czy wersja spełnia klucz z `mendix_version.json` (`>=11.17.0`, `<8.5.0`, `8.8.*`, `11.17.0`). */
export function matchesMendixKey(version, key) {
  const m = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(key.trim());
  const [, op = '=', target] = m;
  if (target.includes('*')) {
    const v = parseVersion(version);
    return target.split('.').every((t, i) => t === '*' || Number(t) === (v[i] ?? 0));
  }
  const c = compareVersions(version, target);
  return { '>=': c >= 0, '<=': c <= 0, '>': c > 0, '<': c < 0, '=': c === 0 }[op];
}

/** Pierwszy (w kolejności pliku) zakres pasujący do wersji Mendix albo null. */
export function findTemplateRange(mendixVersion, mendixVersionMap) {
  for (const [key, range] of Object.entries(mendixVersionMap)) {
    if (matchesMendixKey(mendixVersion, key)) return { key, min: range.min, max: range.max };
  }
  return null;
}

/** `max` z gwiazdkami (`21.*.*`, `19.0.*`) lub dokładną wartością (`14.1.2`, włącznie). */
export function satisfiesMax(version, max) {
  const v = parseVersion(version);
  const parts = max.split('.');
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === '*') return true;
    const d = (v[i] ?? 0) - Number(parts[i]);
    if (d !== 0) return d < 0;
  }
  return true;
}

export function satisfiesRange(version, range) {
  return compareVersions(version, range.min) >= 0 && satisfiesMax(version, range.max);
}

const isStableTag = (t) => /^v\d+\.\d+\.\d+$/.test(t);

/**
 * Najnowsza wersja szablonu zgodna z wersją Mendix.
 * @returns {{tag: string, range: {key: string, min: string, max: string}}}
 */
export function selectTemplateVersion(mendixVersion, mendixVersionMap, releases) {
  const range = findTemplateRange(mendixVersion, mendixVersionMap);
  if (!range) {
    throw new TemplateError(
      `Brak wersji native-template dla Mendix ${mendixVersion} w mendix_version.json.`,
    );
  }
  const candidates = releases
    .filter((r) => !r.draft && !r.prerelease && isStableTag(r.tag_name))
    .map((r) => r.tag_name)
    .filter((t) => satisfiesRange(t, range))
    .sort((a, b) => compareVersions(b, a));
  if (candidates.length === 0) {
    throw new TemplateError(
      `Nie znaleziono wydania native-template w zakresie ${range.min} – ${range.max} (Mendix ${mendixVersion}).`,
    );
  }
  return { tag: candidates[0], range };
}

// ---------------------------------------------------------------- sieć + cache

export function defaultCacheDir({ platform = process.platform, env = process.env } = {}) {
  if (env.MXNB_CACHE_DIR) return env.MXNB_CACHE_DIR;
  if (platform === 'win32') {
    return path.win32.join(
      env.LOCALAPPDATA ?? path.win32.join(os.homedir(), 'AppData', 'Local'),
      'mxnb',
      'cache',
    );
  }
  return path.posix.join(env.XDG_CACHE_HOME ?? path.posix.join(os.homedir(), '.cache'), 'mxnb');
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function writeJsonAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(data));
  await rename(`${file}.tmp`, file);
}

function networkHint(err) {
  return (
    `${err.message}. Sprawdź połączenie z internetem. Za firmowym proxy ustaw zmienne HTTPS_PROXY ` +
    `i NODE_USE_ENV_PROXY=1 (Node 24 albo 22.21+).`
  );
}

/** Aktualny `mendix_version.json` z gałęzi master (cache 1 h); w razie błędu – cache lub kopia wbudowana. */
export async function fetchMendixVersionMap({
  fetch = globalThis.fetch,
  cacheDir,
  log = () => {},
  now = Date.now,
} = {}) {
  const file = path.join(cacheDir, 'mendix_version.json');
  const cached = await readJson(file);
  if (cached && now() - cached.fetchedAt < CACHE_TTL_MS) return cached.data;
  try {
    const res = await fetch(RAW_MENDIX_VERSION, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    await writeJsonAtomic(file, { fetchedAt: now(), data });
    return data;
  } catch (err) {
    log(
      `Nie można pobrać mendix_version.json (${err.message}) – używam ${cached ? 'zapisanej kopii' : 'kopii wbudowanej'}.`,
      'warn',
    );
    return cached?.data ?? BUNDLED_MENDIX_VERSION;
  }
}

/**
 * Wszystkie wydania z GitHub Releases (strony po 100), cache 1 h + ETag (odpowiedź 304 nie zużywa limitu API).
 * Token z `GITHUB_TOKEN` (opcjonalny) podnosi limit z 60 do 5000 zapytań/h.
 * Gdy API niedostępne: zapisany cache, a ostatecznie `git ls-remote --tags`.
 */
export async function fetchReleases({
  fetch = globalThis.fetch,
  cacheDir,
  token,
  log = () => {},
  now = Date.now,
  gitLsRemote = defaultGitLsRemote,
} = {}) {
  const file = path.join(cacheDir, 'releases.json');
  const cached = await readJson(file);
  if (cached && now() - cached.fetchedAt < CACHE_TTL_MS) return cached.releases;

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token && { Authorization: `Bearer ${token}` }),
  };
  try {
    const releases = [];
    let etag;
    for (let page = 1; page <= 20; page++) {
      const h = { ...headers };
      if (page === 1 && cached?.etag) h['If-None-Match'] = cached.etag;
      const res = await fetch(`${API_RELEASES}?per_page=100&page=${page}`, { headers: h });
      if (page === 1 && res.status === 304) {
        await writeJsonAtomic(file, { ...cached, fetchedAt: now() });
        return cached.releases;
      }
      if (!res.ok) {
        const limited =
          (res.status === 403 || res.status === 429) &&
          res.headers.get('x-ratelimit-remaining') === '0';
        throw new Error(
          limited
            ? 'przekroczono limit zapytań GitHub API (60/h bez tokenu) – odczekaj albo ustaw zmienną GITHUB_TOKEN'
            : `GitHub API odpowiedziało HTTP ${res.status}`,
        );
      }
      if (page === 1) etag = res.headers.get('etag') ?? undefined;
      const batch = await res.json();
      releases.push(...batch.map((r) => Object.fromEntries(RELEASE_FIELDS.map((f) => [f, r[f]]))));
      if (batch.length < 100) break;
    }
    await writeJsonAtomic(file, { fetchedAt: now(), etag, releases });
    return releases;
  } catch (err) {
    if (cached) {
      log(`Nie można odświeżyć listy wydań (${err.message}) – używam zapisanej kopii.`, 'warn');
      return cached.releases;
    }
    log(
      `Nie można pobrać listy wydań z GitHub API (${err.message}) – próbuję git ls-remote.`,
      'warn',
    );
    try {
      const tags = await gitLsRemote();
      return tags.map((t) => ({ tag_name: t, draft: false, prerelease: false }));
    } catch (gitErr) {
      throw new TemplateError(
        `Nie można ustalić wersji native-template: ${networkHint(err)} (git ls-remote: ${gitErr.message})`,
        { cause: err },
      );
    }
  }
}

async function defaultGitLsRemote() {
  const res = await runProcess('git', ['ls-remote', '--tags', '--refs', `${REPO_URL}.git`], {
    capture: true,
    timeoutMs: 60000,
  });
  return res.stdout
    .split('\n')
    .map((l) => /refs\/tags\/(\S+)$/.exec(l)?.[1])
    .filter(Boolean);
}

/** Pobiera archiwum tagu do cache (o ile go tam nie ma). Zwraca ścieżkę pliku .tar.gz. */
export async function downloadTemplate(
  tag,
  { fetch = globalThis.fetch, cacheDir, log = () => {} },
) {
  const file = path.join(cacheDir, 'templates', `${TEMPLATE_REPO}-${tag}.tar.gz`);
  if ((await stat(file).catch(() => null))?.size > 0) {
    log(`Szablon ${tag} z cache: ${file}`);
    return file;
  }
  await mkdir(path.dirname(file), { recursive: true });
  const url = tarballUrl(tag);
  log(`Pobieranie ${url}`);
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  } catch (err) {
    throw new TemplateError(`Nie można pobrać szablonu ${tag}: ${networkHint(err)}`, {
      cause: err,
    });
  }
  if (res.status === 404)
    throw new TemplateError(`Nie ma wersji native-template ${tag} (HTTP 404: ${url}).`);
  if (!res.ok || !res.body)
    throw new TemplateError(`Nie można pobrać szablonu ${tag}: HTTP ${res.status} (${url}).`);
  const part = `${file}.part`;
  await streamPipeline(Readable.fromWeb(res.body), createWriteStream(part));
  await rename(part, file);
  return file;
}

/**
 * Rozpakowuje archiwum do workDir (bez katalogu najwyższego poziomu). Wcześniejsza zawartość workDir
 * jest usuwana z wyjątkiem `PRESERVED_ENTRIES` (stan mxnb, node_modules).
 */
export async function extractTemplate(archive, workDir) {
  await mkdir(workDir, { recursive: true });
  for (const entry of await readdir(workDir)) {
    if (!PRESERVED_ENTRIES.includes(entry)) {
      await rm(path.join(workDir, entry), { recursive: true, force: true, maxRetries: 3 });
    }
  }
  try {
    await tar.x({ file: archive, cwd: workDir, strip: 1, strict: true });
  } catch (err) {
    await rm(archive, { force: true }); // uszkodzony plik w cache – przy następnym uruchomieniu pobierz ponownie
    throw new TemplateError(`Nie można rozpakować ${archive}: ${err.message}`, { cause: err });
  }
  for (const entry of REMOVED_TEMPLATE_ENTRIES) {
    await rm(path.join(workDir, entry), { recursive: true, force: true });
  }
}

/** Zapis `.template_version` (bez nowej linii) i `.mx/releases_list.json` (wcięcie 4). */
export async function writeTemplateMetadata(workDir, tag, releases) {
  await writeFile(path.join(workDir, '.template_version'), tag, 'utf8');
  await mkdir(path.join(workDir, '.mx'), { recursive: true });
  const list = releases.filter((r) => r.id !== undefined);
  await writeFile(
    path.join(workDir, '.mx', 'releases_list.json'),
    JSON.stringify(list, null, 4) + '\n',
    'utf8',
  );
}

/** Krok pipeline'u „template”. */
export function createTemplateStep(config, deps = {}) {
  return {
    id: 'template',
    title: 'Pobranie szablonu native-template',
    async run(ctx) {
      const env = deps.env ?? process.env;
      const cacheDir = deps.cacheDir ?? defaultCacheDir({ env });
      const common = { fetch: deps.fetch, cacheDir, log: ctx.log, now: deps.now };
      const mendixVersion =
        ctx.outputs.preflight?.mendixVersion ??
        (await (deps.readMendixVersion ?? readMendixVersion)(config.mendix.projectFile));
      const releases = await fetchReleases({
        ...common,
        token: env.GITHUB_TOKEN,
        gitLsRemote: deps.gitLsRemote,
      });

      let tag;
      let range = null;
      if (config.templateVersion) {
        tag = config.templateVersion.startsWith('v')
          ? config.templateVersion
          : `v${config.templateVersion}`;
        const map = await fetchMendixVersionMap(common);
        range = findTemplateRange(mendixVersion, map);
        if (range && !satisfiesRange(tag, range)) {
          ctx.log(
            `Wymuszona wersja szablonu ${tag} jest poza zakresem zgodnym z Mendix ${mendixVersion} (${range.min} – ${range.max}).`,
            'warn',
          );
        }
      } else {
        const map = await fetchMendixVersionMap(common);
        ({ tag, range } = selectTemplateVersion(mendixVersion, map, releases));
      }
      ctx.log(
        `Mendix ${mendixVersion} → native-template ${tag}${range ? ` (zakres ${range.min} – ${range.max})` : ''}`,
      );
      ctx.progress({ message: `pobieranie ${tag}` });
      const archive = await downloadTemplate(tag, common);
      ctx.progress({ message: 'rozpakowywanie' });
      await extractTemplate(archive, config.workDir);
      await writeTemplateMetadata(config.workDir, tag, releases);
      return { templateVersion: tag, mendixVersion, range };
    },
  };
}
