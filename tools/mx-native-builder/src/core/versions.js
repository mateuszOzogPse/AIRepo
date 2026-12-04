/** Porównywanie wersji i parsowanie wyjścia narzędzi. */

/** `"11.17.0"` → `[11, 17, 0]`; brakujące składowe = 0; prefiks `v` i sufiksy (`-beta`, `+1`) ignorowane. */
export function parseVersion(v) {
  const m = /^v?(\d+(?:\.\d+)*)/.exec(String(v).trim());
  if (!m) throw new Error(`Niepoprawna wersja: ${v}`);
  return m[1].split('.').map(Number);
}

/** Wynik < 0, 0, > 0 jak w sortowaniu. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Główny numer wersji Javy z wyjścia `java -version` (`1.8.0_392` → 8, `17.0.9` → 17, `25` → 25). */
export function parseJavaVersion(output) {
  const m = /version "([^"]+)"/.exec(output) ?? /(?:openjdk|java) (\d+[\d.]*)/i.exec(output);
  if (!m) return null;
  const parts = parseVersion(m[1]);
  const major = parts[0] === 1 ? parts[1] : parts[0];
  return { major, full: m[1] };
}
