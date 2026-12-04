import { readFileSync } from 'node:fs';

/** Wersja narzędzia z package.json. */
export function toolVersion() {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  return pkg.version;
}
