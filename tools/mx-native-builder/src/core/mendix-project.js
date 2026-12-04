/** Odczyt metadanych projektu Mendix (.mpr = baza SQLite). */

/**
 * Wersja Studio Pro, w której zapisano projekt (`_MetaData._ProductVersion`), np. `11.17.0`.
 * Używa wbudowanego `node:sqlite` (Node ≥ 22.5), tylko do odczytu.
 */
export async function readMendixVersion(mprPath) {
  const { DatabaseSync } = await importSqliteQuietly();
  let db;
  try {
    db = new DatabaseSync(mprPath, { readOnly: true });
    const row = db.prepare('SELECT _ProductVersion AS v FROM _MetaData').get();
    if (!row?.v) throw new Error('brak _ProductVersion w _MetaData');
    return String(row.v);
  } catch (err) {
    throw new Error(`Nie można odczytać wersji Mendix z ${mprPath}: ${err.message}`, {
      cause: err,
    });
  } finally {
    db?.close();
  }
}

// node:sqlite emituje ExperimentalWarning – nie zaśmiecamy nim konsoli użytkownika.
async function importSqliteQuietly() {
  const original = process.emitWarning;
  process.emitWarning = (warning, ...rest) => {
    const type = typeof rest[0] === 'string' ? rest[0] : rest[0]?.type;
    if (type === 'ExperimentalWarning' && String(warning).includes('SQLite')) return;
    return original.call(process, warning, ...rest);
  };
  try {
    return await import('node:sqlite');
  } finally {
    process.emitWarning = original;
  }
}
