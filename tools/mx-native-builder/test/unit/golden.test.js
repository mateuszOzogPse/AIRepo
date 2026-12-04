import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const GOLDEN = fileURLToPath(new URL('../golden/AIAppMobile/', import.meta.url));

test('projekt golden AIAppMobile jest w test/golden (T1.2)', () => {
  for (const f of [
    'config.json',
    'package.json',
    '.native_dependencies',
    'android/app/build.gradle',
    'android/app/src/main/assets/index.android.bundle',
    'assets/icons/android.json',
  ]) {
    assert.ok(existsSync(path.join(GOLDEN, f)), `brak pliku golden: ${f}`);
  }
  assert.equal(readFileSync(path.join(GOLDEN, '.template_version'), 'utf8'), 'v21.0.1');
});
