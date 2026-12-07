// Test sieciowy (opcjonalny): MXNB_NETWORK_TESTS=1 npm run test:network
// Wymaga dostępu do api.github.com, codeload.github.com, raw.githubusercontent.com i programu git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  fetchReleases,
  fetchMendixVersionMap,
  selectTemplateVersion,
  downloadTemplate,
  extractTemplate,
  REMOVED_TEMPLATE_ENTRIES,
} from '../../src/core/template.js';

const enabled = process.env.MXNB_NETWORK_TESTS === '1';

// .git – metadane klonu; REMOVED_TEMPLATE_ENTRIES (.github) – narzędzie celowo usuwa je po rozpakowaniu (T1.14)
const IGNORED_TOP = new Set(['.git', ...REMOVED_TEMPLATE_ENTRIES]);

async function listFiles(root, rel = '') {
  const out = [];
  for (const e of await readdir(path.join(root, rel), { withFileTypes: true })) {
    if (!rel && IGNORED_TOP.has(e.name)) continue;
    const r = path.join(rel, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(root, r)));
    else out.push(r.split(path.sep).join('/'));
  }
  return out.sort();
}

test(
  'GitHub: Mendix 11.17.0 → v21.x; pobrane drzewo v21.0.1 = tag v21.0.1 (bez .github)',
  { skip: !enabled, timeout: 600000 },
  async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb net '));
    try {
      const cacheDir = path.join(tmp, 'cache');
      const releases = await fetchReleases({ cacheDir, token: process.env.GITHUB_TOKEN });
      const map = await fetchMendixVersionMap({ cacheDir });
      const { tag } = selectTemplateVersion('11.17.0', map, releases);
      assert.match(tag, /^v21\./);
      assert.ok(
        releases.some((r) => r.tag_name === 'v21.0.1'),
        'v21.0.1 na liście wydań',
      );

      const archive = await downloadTemplate('v21.0.1', { cacheDir });
      const extracted = path.join(tmp, 'ext');
      await extractTemplate(archive, extracted);
      const clone = path.join(tmp, 'clone');
      execFileSync(
        'git',
        [
          '-c',
          'advice.detachedHead=false',
          'clone',
          '-q',
          '--depth',
          '1',
          '--branch',
          'v21.0.1',
          'https://github.com/mendix/native-template.git',
          clone,
        ],
        {
          stdio: 'inherit',
          env: { ...process.env, GIT_CONFIG_PARAMETERS: "'core.autocrlf=false'" },
        },
      );
      const a = await listFiles(extracted);
      const b = await listFiles(clone);
      assert.deepEqual(a, b);
      for (const f of a) {
        const [x, y] = await Promise.all([
          readFile(path.join(extracted, f)),
          readFile(path.join(clone, f)),
        ]);
        assert.ok(x.equals(y), `różnica w pliku ${f}`);
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  },
);
