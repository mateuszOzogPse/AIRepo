// Porównanie wygenerowanego projektu natywnego z projektem referencyjnym (golden) – T1.14.
// Użycie z linii poleceń (diagnostyka): node test/support/golden-compare.js <wynik> <golden>
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Katalogi pomijane w całości (na każdym poziomie). */
export const IGNORED_DIRS = new Set([
  'node_modules',
  'build',
  'Pods',
  '.gradle',
  '.cxx',
  '.kotlin',
  '.mxnb',
  '.git',
]);

/** Pliki pomijane (ścieżki względne, `/`) – z uzasadnieniem. */
export const IGNORED_FILES = {
  '.mx/releases_list.json':
    'lista wydań z GitHub API w chwili budowania (golden: pierwsza strona z dnia buildu, bez v21.x)',
  'native_mobile_toolkit.log': 'log toolkitu (tylko z --dump)',
};

const TEXT_EXT =
  /\.(json|js|mjs|cjs|ts|tsx|java|kt|kts|gradle|properties|xml|plist|pbxproj|xcconfig|txt|md|yml|yaml|sh|bat|cmd|rb|lock|h|m|mm|swift|pro|cfg|storyboard|xcscheme|xcworkspacedata|entitlements|patch|podspec|bundle)$|(^|\/)(Podfile|Gemfile|gradlew|\.[a-z_]+)$/i;

/**
 * Znane różnice iOS między toolkitem 1.0.127 a Native Mobile Builder 1.0.147 (research.md, T0.3).
 * iOS jest poza zakresem v1 (D1) – normalizujemy OBA pliki do wspólnej postaci, więc każda INNA zmiana
 * w tych plikach nadal zostanie wykryta.
 */
export const KNOWN_DIFFERENCES = {
  'ios/Config/config.xcconfig': {
    reason: 'builder dopisuje HERMES_ENABLED = YES i escapuje końcowy / w RUNTIME_URL',
    normalize: (t) =>
      t
        .split('\n')
        .filter((l) => !/^HERMES_ENABLED\s*=/.test(l))
        .map((l) => (l.startsWith('RUNTIME_URL') ? l.replace(/\\\//g, '/') : l))
        .join('\n')
        .trimEnd(),
  },
  'ios/nativeTemplate/Info.plist': {
    reason:
      'builder dopisuje FirebaseMessagingAutoInitEnabled / FirebaseAppDelegateProxyEnabled = false',
    normalize: (t) =>
      t.replace(
        /\s*<key>(FirebaseMessagingAutoInitEnabled|FirebaseAppDelegateProxyEnabled)<\/key>\s*<(true|false)\/>/g,
        '',
      ),
  },
  'ios/Podfile': {
    reason: 'kosmetyka – wcięcia i puste linie',
    normalize: (t) =>
      t
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n'),
  },
};

/** Losowe identyfikatory obiektów Xcode (24 znaki hex) → kolejne numery wg pierwszego wystąpienia. */
export function normalizePbxproj(text) {
  const ids = new Map();
  return text.replace(/\b[0-9A-F]{24}\b/g, (id) => {
    if (!ids.has(id)) ids.set(id, `ID${String(ids.size + 1).padStart(4, '0')}`);
    return ids.get(id);
  });
}

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonicalJson(value[k])]),
    );
  }
  return value;
}

/** Normalizacja treści pliku do porównania. Zwraca Buffer (binarne) albo string. */
export function normalize(rel, buf) {
  if (!TEXT_EXT.test(rel) || buf.includes(0)) return buf;
  let t = buf
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  if (rel.endsWith('.json')) {
    try {
      return JSON.stringify(canonicalJson(JSON.parse(t)), null, 2);
    } catch {
      /* nie-JSON mimo rozszerzenia – porównujemy jako tekst */
    }
  }
  if (rel.endsWith('.pbxproj')) t = normalizePbxproj(t);
  if (/\.(xml|plist)$/.test(rel)) {
    t = t
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n');
  }
  const known = KNOWN_DIFFERENCES[rel];
  if (known) t = known.normalize(t);
  return t.replace(/\n+$/, '');
}

export async function listFiles(root, rel = '') {
  const out = [];
  let entries;
  try {
    entries = await readdir(path.join(root, rel), { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT' && rel === '') throw new Error(`Katalog nie istnieje: ${root}`);
    throw err;
  }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!IGNORED_DIRS.has(e.name)) out.push(...(await listFiles(root, r)));
    } else if (e.isFile() && !Object.hasOwn(IGNORED_FILES, r)) {
      out.push(r);
    }
  }
  return out.sort();
}

function firstDifference(a, b) {
  const la = a.split('\n');
  const lb = b.split('\n');
  for (let i = 0; i < Math.max(la.length, lb.length); i++) {
    if (la[i] !== lb[i]) {
      return `linia ${i + 1}:\n      wynik : ${la[i] ?? '(koniec pliku)'}\n      golden: ${lb[i] ?? '(koniec pliku)'}`;
    }
  }
  return 'różnica w treści';
}

/**
 * @returns {Promise<{differences: {file: string, kind: 'missing'|'extra'|'content', detail?: string}[], compared: number}>}
 */
export async function compareTrees(actualDir, goldenDir) {
  const [actual, golden] = await Promise.all([listFiles(actualDir), listFiles(goldenDir)]);
  const a = new Set(actual);
  const differences = [];
  for (const f of golden) if (!a.has(f)) differences.push({ file: f, kind: 'missing' });
  const g = new Set(golden);
  for (const f of actual) if (!g.has(f)) differences.push({ file: f, kind: 'extra' });
  let compared = 0;
  for (const f of golden) {
    if (!a.has(f)) continue;
    compared++;
    const [x, y] = await Promise.all([
      readFile(path.join(actualDir, f)),
      readFile(path.join(goldenDir, f)),
    ]);
    const nx = normalize(f, x);
    const ny = normalize(f, y);
    const same = Buffer.isBuffer(nx) ? Buffer.isBuffer(ny) && nx.equals(ny) : nx === ny;
    if (!same) {
      differences.push({
        file: f,
        kind: 'content',
        detail:
          typeof nx === 'string' && typeof ny === 'string'
            ? firstDifference(nx, ny)
            : 'plik binarny różni się',
      });
    }
  }
  differences.sort((p, q) => (p.file < q.file ? -1 : 1));
  return { differences, compared };
}

const KIND = {
  missing: 'brak w wyniku',
  extra: 'nadmiarowy (brak w golden)',
  content: 'inna treść',
};

export function formatReport({ differences, compared }) {
  if (differences.length === 0) return `Zgodne z golden (porównano ${compared} plików).`;
  return [
    `Różnice względem golden: ${differences.length} (porównano ${compared} plików):`,
    ...differences.map(
      (d) => `  ${d.file} → ${KIND[d.kind]}${d.detail ? `\n      ${d.detail}` : ''}`,
    ),
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [actual, golden] = process.argv.slice(2);
  if (!actual || !golden) {
    console.error('Użycie: node test/support/golden-compare.js <wynik> <golden>');
    process.exit(2);
  }
  const res = await compareTrees(actual, golden);
  console.log(formatReport(res));
  process.exitCode = res.differences.length ? 1 : 0;
}
