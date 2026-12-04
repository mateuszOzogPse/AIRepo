import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import * as tar from 'tar';
import {
  matchesMendixKey,
  findTemplateRange,
  satisfiesMax,
  selectTemplateVersion,
  fetchReleases,
  fetchMendixVersionMap,
  downloadTemplate,
  extractTemplate,
  createTemplateStep,
  tarballUrl,
  BUNDLED_MENDIX_VERSION,
  RELEASE_FIELDS,
  defaultCacheDir,
} from '../../src/core/template.js';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const GOLDEN = here('../golden/AIAppMobile/');
const GOLDEN_RELEASES = JSON.parse(
  readFileSync(path.join(GOLDEN, '.mx/releases_list.json'), 'utf8'),
);
const MAP = JSON.parse(readFileSync(path.join(GOLDEN, 'mendix_version.json'), 'utf8'));

const rel = (tag, extra = {}) => ({
  id: Number(tag.replace(/\D/g, '')),
  tag_name: tag,
  name: `Release ${tag.slice(1)}`,
  draft: false,
  prerelease: false,
  body: '',
  created_at: '2026-11-20T10:00:00Z',
  published_at: '2026-11-20T10:00:00Z',
  tarball_url: `https://api.github.com/repos/mendix/native-template/tarball/${tag}`,
  zipball_url: `https://api.github.com/repos/mendix/native-template/zipball/${tag}`,
  ...extra,
});
// lista z golden nie zawiera v21.x (builder zapisał tylko pierwszą stronę) – dokładamy je
const RELEASES = [
  rel('v21.2.0', { draft: true }),
  rel('v21.1.0', { prerelease: true }),
  rel('v21.0.1'),
  rel('v21.0.0'),
  ...GOLDEN_RELEASES,
];

let tmp;
before(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb szablon '));
});
after(async () => {
  await rm(tmp, { recursive: true, force: true });
});

test('wybór szablonu: 11.17.0→21.x, 11.13.0→20.x, 11.12.0→19.1.x, 11.10.0→19.0.x', () => {
  const cases = [
    ['11.17.0', 'v21.0.1'],
    ['11.18.2', 'v21.0.1'],
    ['11.13.0', 'v20.0.2'],
    ['11.12.0', /^v19\.1\.\d+$/],
    ['11.10.0', /^v19\.0\.\d+$/],
  ];
  for (const [mx, want] of cases) {
    const { tag } = selectTemplateVersion(mx, MAP, RELEASES);
    if (want instanceof RegExp) assert.match(tag, want, mx);
    else assert.equal(tag, want, mx);
  }
  assert.equal(selectTemplateVersion('11.12.0', MAP, RELEASES).tag, 'v19.1.8');
  assert.equal(selectTemplateVersion('11.10.0', MAP, RELEASES).tag, 'v19.0.5');
});

test('drafty i prerelease są pomijane', () => {
  assert.equal(selectTemplateVersion('11.17.0', MAP, RELEASES).tag, 'v21.0.1');
});

test('brak pasującego wydania / zakresu → czytelny błąd', () => {
  assert.throws(
    () => selectTemplateVersion('11.17.0', MAP, GOLDEN_RELEASES),
    /w zakresie 21\.0\.0 – 21\.\*\.\*/,
  );
  assert.throws(
    () =>
      selectTemplateVersion('11.17.0', { '>=12.0.0': { min: '1.0.0', max: '1.*.*' } }, RELEASES),
    /Brak wersji/,
  );
});

test('klucze mendix_version.json i zakres max', () => {
  assert.ok(matchesMendixKey('11.17.0', '>=11.17.0'));
  assert.ok(!matchesMendixKey('11.16.9', '>=11.17.0'));
  assert.ok(matchesMendixKey('8.8.3', '8.8.*'));
  assert.ok(matchesMendixKey('8.4.9', '<8.5.0'));
  assert.equal(findTemplateRange('8.8.3', MAP).key, '8.8.*');
  assert.equal(findTemplateRange('10.23.5', MAP).max, '14.1.2');
  assert.ok(satisfiesMax('v14.1.2', '14.1.2'));
  assert.ok(!satisfiesMax('v14.1.3', '14.1.2'));
  assert.ok(satisfiesMax('v19.0.9', '19.0.*'));
  assert.ok(!satisfiesMax('v19.1.0', '19.0.*'));
  assert.deepEqual(BUNDLED_MENDIX_VERSION, MAP);
});

test('domyślny katalog cache', () => {
  assert.equal(
    defaultCacheDir({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\jan\\AppData\\Local' } }),
    'C:\\Users\\jan\\AppData\\Local\\mxnb\\cache',
  );
  assert.equal(defaultCacheDir({ platform: 'linux', env: { XDG_CACHE_HOME: '/c' } }), '/c/mxnb');
});

// ---- atrapa GitHub API

function fakeGitHub({
  pages = [RELEASES.slice(0, 100), RELEASES.slice(100)],
  status = 200,
  rateLimited = false,
} = {}) {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push({ url, headers: opts.headers ?? {} });
    if (url.includes('mendix_version.json')) return Response.json(MAP);
    const page = Number(new URL(url).searchParams.get('page'));
    if (rateLimited)
      return new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    if (status !== 200) return new Response('{}', { status });
    if (page === 1 && opts.headers?.['If-None-Match'] === '"e1"')
      return new Response(null, { status: 304 });
    const extra = pages[page - 1].map((r) => ({ ...r, author: { login: 'x' }, assets: [] }));
    return Response.json(extra, { headers: page === 1 ? { etag: '"e1"' } : {} });
  };
  return { fetch, calls };
}

test('fetchReleases: stronicowanie, tylko wybrane pola, token, cache i ETag', async () => {
  const cacheDir = path.join(tmp, 'cache1');
  const gh = fakeGitHub();
  let t = 1000;
  const now = () => t;
  const r1 = await fetchReleases({ fetch: gh.fetch, cacheDir, token: 'tok', now });
  assert.equal(r1.length, RELEASES.length);
  assert.deepEqual(Object.keys(r1[0]), RELEASE_FIELDS);
  assert.equal(gh.calls.length, 2);
  assert.equal(gh.calls[0].headers.Authorization, 'Bearer tok');
  // w ciągu godziny – bez zapytań
  await fetchReleases({ fetch: gh.fetch, cacheDir, now });
  assert.equal(gh.calls.length, 2);
  // po godzinie – zapytanie warunkowe, 304
  t += 2 * 60 * 60 * 1000;
  const r3 = await fetchReleases({ fetch: gh.fetch, cacheDir, now });
  assert.equal(gh.calls.length, 3);
  assert.equal(gh.calls[2].headers['If-None-Match'], '"e1"');
  assert.equal(r3.length, RELEASES.length);
});

test('fetchReleases: limit API bez cache → git ls-remote; z cache → cache i ostrzeżenie', async () => {
  const logs = [];
  const log = (m, l) => logs.push(`${l}:${m}`);
  const viaGit = await fetchReleases({
    fetch: fakeGitHub({ rateLimited: true }).fetch,
    cacheDir: path.join(tmp, 'cache2'),
    log,
    gitLsRemote: async () => ['v21.0.1', 'v20.0.2'],
  });
  assert.deepEqual(
    viaGit.map((r) => r.tag_name),
    ['v21.0.1', 'v20.0.2'],
  );
  assert.match(logs.join('\n'), /limit zapytań GitHub API.*GITHUB_TOKEN/);
  assert.equal(selectTemplateVersion('11.17.0', MAP, viaGit).tag, 'v21.0.1');

  await assert.rejects(
    fetchReleases({
      fetch: async () => {
        throw new Error('getaddrinfo ENOTFOUND api.github.com');
      },
      cacheDir: path.join(tmp, 'cache3'),
      gitLsRemote: async () => {
        throw new Error('git nie znaleziony');
      },
    }),
    /ENOTFOUND.*HTTPS_PROXY.*NODE_USE_ENV_PROXY/,
  );
});

test('fetchMendixVersionMap: błąd sieci → kopia wbudowana', async () => {
  const logs = [];
  const map = await fetchMendixVersionMap({
    fetch: async () => new Response('', { status: 500 }),
    cacheDir: path.join(tmp, 'cache4'),
    log: (m) => logs.push(m),
  });
  assert.deepEqual(map, BUNDLED_MENDIX_VERSION);
  assert.match(logs[0], /kopii wbudowanej/);
});

// ---- archiwum szablonu

async function makeTarball(tag) {
  const src = path.join(tmp, `src-${tag}`);
  const top = `native-template-${tag.slice(1)}`;
  const long = path.join(
    src,
    top,
    'android',
    'app',
    'src',
    'main',
    'java',
    'com',
    'mendix',
    'nativetemplate',
    'bardzo-dluga-nazwa-katalogu-'.repeat(3),
  );
  await mkdir(long, { recursive: true });
  await writeFile(path.join(long, 'Plik.kt'), 'class A');
  await mkdir(path.join(src, top, 'android'), { recursive: true });
  await writeFile(path.join(src, top, 'android', 'gradlew.bat'), '@echo off\r\nrem CRLF\r\n');
  await writeFile(path.join(src, top, 'package.json'), '{"name":"native-template"}\n');
  await mkdir(path.join(src, top, '.github', 'workflows'), { recursive: true });
  await writeFile(path.join(src, top, '.github', 'workflows', 'ci.yml'), 'x');
  await writeFile(path.join(src, top, 'mendix_version.json'), JSON.stringify(MAP));
  const file = path.join(tmp, `${tag}.tar.gz`);
  await tar.c({ gzip: true, file, cwd: src, portable: true }, [top]);
  return file;
}

function fakeCodeload(tarFile) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (url.includes('mendix_version.json')) return Response.json(MAP);
    if (url.startsWith('https://api.github.com/'))
      return Response.json(
        new URL(url).searchParams.get('page') === '1' ? RELEASES.slice(0, 50) : [],
      );
    if (url === tarballUrl('v21.0.1')) return new Response(readFileSync(tarFile));
    return new Response('nie ma', { status: 404 });
  };
  return { fetch, calls };
}

test('pobranie (z cache przy drugim razie) i rozpakowanie: CRLF, długie ścieżki, sprzątanie, node_modules zostaje', async () => {
  const tarFile = await makeTarball('v21.0.1');
  const cacheDir = path.join(tmp, 'cache5');
  const cl = fakeCodeload(tarFile);
  const a1 = await downloadTemplate('v21.0.1', { fetch: cl.fetch, cacheDir });
  const a2 = await downloadTemplate('v21.0.1', { fetch: cl.fetch, cacheDir });
  assert.equal(a1, a2);
  assert.equal(cl.calls.length, 1);

  const work = path.join(tmp, 'work ze spacją');
  await mkdir(path.join(work, 'node_modules', 'x'), { recursive: true });
  await mkdir(path.join(work, '.mxnb'), { recursive: true });
  await writeFile(path.join(work, 'stary-plik.txt'), 'x');
  await extractTemplate(a1, work);
  assert.equal(
    await readFile(path.join(work, 'android', 'gradlew.bat'), 'utf8'),
    '@echo off\r\nrem CRLF\r\n',
  );
  assert.ok(existsSync(path.join(work, 'node_modules', 'x')));
  assert.ok(existsSync(path.join(work, '.mxnb')));
  assert.equal(existsSync(path.join(work, 'stary-plik.txt')), false);
  assert.equal(existsSync(path.join(work, '.github')), false, 'builder usuwa .github szablonu');
  assert.ok((await readdir(work)).includes('package.json'));

  await assert.rejects(
    downloadTemplate('v99.0.0', { fetch: cl.fetch, cacheDir }),
    /Nie ma wersji native-template v99\.0\.0/,
  );
});

test('krok „template”: wybór, rozpakowanie, .template_version bez nowej linii, releases_list.json', async () => {
  const tarFile = await makeTarball('v21.0.1');
  const cl = fakeCodeload(tarFile);
  const workDir = path.join(tmp, 'work-step');
  const step = createTemplateStep(
    { workDir, mendix: { projectFile: 'x.mpr' } },
    { fetch: cl.fetch, cacheDir: path.join(tmp, 'cache6'), env: {} },
  );
  const logs = [];
  const out = await step.run({
    outputs: { preflight: { mendixVersion: '11.17.0' } },
    log: (m) => logs.push(m),
    progress: () => {},
  });
  assert.equal(out.templateVersion, 'v21.0.1');
  assert.equal(await readFile(path.join(workDir, '.template_version'), 'utf8'), 'v21.0.1');
  const list = await readFile(path.join(workDir, '.mx', 'releases_list.json'), 'utf8');
  assert.match(list, /^\[\n {4}\{\n {8}"id": /);
  assert.deepEqual(Object.keys(JSON.parse(list)[0]), RELEASE_FIELDS);
  assert.ok(logs.some((l) => l.includes('Mendix 11.17.0 → native-template v21.0.1')));
});

test('krok „template”: wymuszona templateVersion poza zakresem → ostrzeżenie', async () => {
  const tarFile = await makeTarball('v21.0.1');
  const logs = [];
  const step = createTemplateStep(
    {
      workDir: path.join(tmp, 'work-forced'),
      templateVersion: '21.0.1',
      mendix: { projectFile: 'x.mpr' },
    },
    { fetch: fakeCodeload(tarFile).fetch, cacheDir: path.join(tmp, 'cache7'), env: {} },
  );
  const out = await step.run({
    outputs: { preflight: { mendixVersion: '11.13.0' } },
    log: (m, l) => logs.push(`${l}:${m}`),
    progress: () => {},
  });
  assert.equal(out.templateVersion, 'v21.0.1');
  assert.ok(logs.some((l) => l.startsWith('warn:') && l.includes('poza zakresem')));
});
