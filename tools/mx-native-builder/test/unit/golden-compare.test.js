import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  compareTrees,
  formatReport,
  normalizePbxproj,
  normalize,
} from '../support/golden-compare.js';

let tmp;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb cmp '));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function tree(name, files) {
  const root = path.join(tmp, name);
  for (const [rel, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await writeFile(path.join(root, rel), content);
  }
  return root;
}

const BASE = {
  'android/gradlew.bat': '@echo off\nrem\n',
  'config.json': '{"a":1,"b":{"c":2}}\n',
  'android/app/src/main/res/values/strings.xml':
    '<resources>\n  <string name="app_name">X</string>\n</resources>\n',
  'ios/Config/config.xcconfig':
    'RUNTIME_URL = http:\\/\\/localhost:8080\\/\nPRODUCT_NAME = X\nHERMES_ENABLED = YES',
  'icon.png': Buffer.from([0x89, 0x50, 0, 1, 2]),
};

test('normalizacja: CRLF, kolejność kluczy JSON, białe znaki XML, ignorowane katalogi i pliki, znane różnice iOS', async () => {
  const golden = await tree('g', { ...BASE, '.mx/releases_list.json': '[1]' });
  const actual = await tree('a', {
    ...BASE,
    'android/gradlew.bat': '@echo off\r\nrem\r\n',
    'config.json': '{\n    "b": {"c": 2},\n    "a": 1\n}',
    'android/app/src/main/res/values/strings.xml':
      '<resources>\r\n    <string name="app_name">X</string>\r\n</resources>',
    'ios/Config/config.xcconfig': 'RUNTIME_URL = http:\\/\\/localhost:8080/\nPRODUCT_NAME = X',
    '.mx/releases_list.json': '[2]',
    'node_modules/x/index.js': 'x',
    'android/app/build/out.apk': 'x',
    '.mxnb/state.json': '{}',
  });
  const res = await compareTrees(actual, golden);
  assert.deepEqual(res.differences, [], formatReport(res));
  assert.match(formatReport(res), /Zgodne z golden \(porównano 5 plików\)/);
});

test('wykrywa brakujące, nadmiarowe i zmienione pliki (także w plikach ze znanymi różnicami)', async () => {
  const golden = await tree('g', BASE);
  const actual = await tree('a', {
    ...BASE,
    'config.json': '{"a":1,"b":{"c":3}}',
    'icon.png': Buffer.from([0x89, 0x50, 0, 1, 9]),
    'ios/Config/config.xcconfig': 'RUNTIME_URL = http:\\/\\/localhost:9090\\/\nPRODUCT_NAME = X',
    'extra.txt': 'x',
  });
  await rm(path.join(actual, 'android', 'gradlew.bat'));
  const res = await compareTrees(actual, golden);
  assert.deepEqual(
    res.differences.map((d) => `${d.file}:${d.kind}`),
    [
      'android/gradlew.bat:missing',
      'config.json:content',
      'extra.txt:extra',
      'icon.png:content',
      'ios/Config/config.xcconfig:content',
    ],
  );
  const report = formatReport(res);
  assert.match(report, /config\.json → inna treść\n\s+linia \d+:\n\s+wynik : .*3/);
  assert.match(report, /icon\.png → inna treść\n\s+plik binarny różni się/);
});

test('project.pbxproj: losowe identyfikatory normalizowane wg kolejności wystąpień', () => {
  const a =
    'A2AF7BA6E01D4A17BB2BD84D /* x */ = {fileRef = 57CEB8F0090D457E83366A26;};\n57CEB8F0090D457E83366A26';
  const b =
    '934D916297A643F78C4DFA9B /* x */ = {fileRef = B49B51B7663A4176BADC6004;};\nB49B51B7663A4176BADC6004';
  assert.equal(normalizePbxproj(a), normalizePbxproj(b));
  assert.notEqual(
    normalizePbxproj(a),
    normalizePbxproj(b.replace(/\nB49B.*$/, '\n934D916297A643F78C4DFA9B')),
  );
  assert.equal(
    normalize('ios/x.pbxproj', Buffer.from(a)),
    normalize('ios/x.pbxproj', Buffer.from(b)),
  );
});
