import { EventEmitter } from 'node:events';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const STATE_DIR = '.mxnb';
export const STATE_FILE = 'state.json';
const STATE_VERSION = 1;

/** Błąd wykonania pipeline'u (z identyfikatorem kroku, gdy dotyczy). */
export class PipelineError extends Error {
  constructor(message, { stepId, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'PipelineError';
    this.stepId = stepId;
  }
}

/**
 * @typedef {object} Step
 * @property {string} id      identyfikator (używany w --from i w stanie)
 * @property {string} title   opis dla użytkownika
 * @property {boolean} [always]  wykonywany także przy `--from` od późniejszego kroku (np. decyzja o podpisie –
 *   hasła żyją tylko w pamięci bieżącego uruchomienia)
 * @property {(ctx: StepContext) => Promise<unknown> | unknown} run
 *   zwracana wartość (JSON) trafia do `state.outputs[id]` i jest dostępna dla kolejnych kroków
 */

/**
 * @typedef {object} StepContext
 * @property {string} workDir
 * @property {Record<string, unknown>} outputs  wyniki wcześniejszych kroków (także z poprzedniego uruchomienia)
 * @property {() => {id: string, status: string, durationMs?: number, startedAt?: string, finishedAt?: string}[]} steps
 *   stan kroków (w kolejności pipeline'u) – np. czasy do raportu
 * @property {(message: string, level?: 'info'|'warn'|'error'|'debug') => void} log
 * @property {(info: {message?: string, fraction?: number}) => void} progress
 * @property {AbortSignal | undefined} signal
 * @property {unknown} options  dowolne dane przekazane do run()
 */

/**
 * Wykonuje kroki po kolei i emituje zdarzenia:
 * `step:start`, `step:progress`, `step:log`, `step:end`, `step:error`.
 * Stan zapisywany jest w `<workDir>/.mxnb/state.json` po rozpoczęciu i zakończeniu każdego kroku.
 */
export class Pipeline extends EventEmitter {
  /**
   * @param {{steps: Step[], workDir: string, now?: () => Date}} opts
   */
  constructor({ steps, workDir, now = () => new Date() }) {
    super();
    if (!Array.isArray(steps) || steps.length === 0) throw new Error('Pipeline wymaga kroków.');
    const ids = new Set();
    for (const s of steps) {
      if (!s?.id || typeof s.run !== 'function') throw new Error('Krok musi mieć id i run().');
      if (ids.has(s.id)) throw new Error(`Zduplikowany identyfikator kroku: ${s.id}`);
      ids.add(s.id);
    }
    if (!workDir) throw new Error('Pipeline wymaga workDir.');
    this.steps = steps;
    this.workDir = path.resolve(workDir);
    this.now = now;
  }

  get statePath() {
    return path.join(this.workDir, STATE_DIR, STATE_FILE);
  }

  /** Odczyt stanu; brak pliku → null. */
  async readState() {
    try {
      return JSON.parse(await readFile(this.statePath, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw new PipelineError(`Nie można odczytać stanu ${this.statePath}: ${err.message}`, {
        cause: err,
      });
    }
  }

  /**
   * @param {{from?: string, dryRun?: boolean, clean?: boolean, signal?: AbortSignal, options?: unknown}} [opts]
   * @returns {Promise<{executed: string[], skipped: string[], dryRun: boolean, state: object|null}>}
   */
  async run({ from, dryRun = false, clean = false, signal, options } = {}) {
    if (from && clean) throw new PipelineError('Opcji --from nie można łączyć z --clean.');
    let startIndex = 0;
    if (from) {
      startIndex = this.steps.findIndex((s) => s.id === from);
      if (startIndex < 0) {
        throw new PipelineError(
          `Nieznany krok „${from}”. Dostępne kroki: ${this.steps.map((s) => s.id).join(', ')}.`,
        );
      }
    }

    let state = null;
    if (!dryRun && clean) await this.#clean();
    if (!clean) state = await this.readState();

    if (startIndex > 0) {
      const missing = this.steps
        .slice(0, startIndex)
        .filter((s) => !s.always && state?.steps?.[s.id]?.status !== 'done')
        .map((s) => s.id);
      if (missing.length > 0) {
        throw new PipelineError(
          `Nie można wznowić od kroku „${from}”: wcześniejsze kroki nie zostały ukończone (${missing.join(', ')}). Uruchom bez --from.`,
        );
      }
    }

    const runIndexes = this.steps
      .map((s, i) => i)
      .filter((i) => i >= startIndex || this.steps[i].always);
    const skipped = this.steps.filter((s, i) => !runIndexes.includes(i)).map((s) => s.id);
    const toRun = runIndexes.map((i) => this.steps[i]);
    const total = this.steps.length;

    if (dryRun) {
      for (const [i, step] of toRun.entries()) {
        const info = { id: step.id, title: step.title, index: runIndexes[i], total, dryRun: true };
        this.emit('step:start', info);
        this.emit('step:end', { ...info, durationMs: 0 });
      }
      return { executed: [], skipped, planned: toRun.map((s) => s.id), dryRun: true, state };
    }

    state = this.#initState(state, toRun);
    const runIds = new Set(toRun.map((s) => s.id));
    await this.#writeState(state);

    const executed = [];
    for (const [i, step] of toRun.entries()) {
      const index = runIndexes[i];
      if (signal?.aborted) {
        throw new PipelineError('Przerwano przez użytkownika.', { stepId: step.id });
      }
      const started = this.now();
      state.steps[step.id] = { status: 'running', startedAt: started.toISOString() };
      await this.#writeState(state);
      this.emit('step:start', { id: step.id, title: step.title, index, total });

      const ctx = {
        workDir: this.workDir,
        outputs: state.outputs,
        signal,
        options,
        // kroki pominięte w tym uruchomieniu (--from) – „skipped”, bez czasów z poprzedniego uruchomienia
        steps: () =>
          this.steps
            .filter((s) => state.steps[s.id])
            .map((s) =>
              runIds.has(s.id)
                ? { id: s.id, title: s.title, ...state.steps[s.id] }
                : { id: s.id, title: s.title, status: 'skipped' },
            ),
        log: (message, level = 'info') => this.emit('step:log', { id: step.id, level, message }),
        progress: ({ message, fraction } = {}) =>
          this.emit('step:progress', { id: step.id, message, fraction }),
      };

      let output;
      try {
        output = await step.run(ctx);
      } catch (err) {
        const finished = this.now();
        state.steps[step.id] = {
          status: 'failed',
          startedAt: started.toISOString(),
          finishedAt: finished.toISOString(),
          durationMs: finished - started,
          error: err?.message ?? String(err),
        };
        await this.#writeState(state);
        this.emit('step:error', { id: step.id, title: step.title, index, total, error: err });
        throw new PipelineError(
          `Krok „${step.title ?? step.id}” zakończył się błędem: ${err?.message ?? err}`,
          {
            stepId: step.id,
            cause: err,
          },
        );
      }

      const finished = this.now();
      const durationMs = finished - started;
      state.steps[step.id] = {
        status: 'done',
        startedAt: started.toISOString(),
        finishedAt: finished.toISOString(),
        durationMs,
      };
      if (output !== undefined) state.outputs[step.id] = output;
      else delete state.outputs[step.id];
      await this.#writeState(state);
      this.emit('step:end', { id: step.id, title: step.title, index, total, durationMs });
      executed.push(step.id);
    }
    return { executed, skipped, dryRun: false, state };
  }

  #initState(prev, toRun) {
    const state = {
      version: STATE_VERSION,
      updatedAt: this.now().toISOString(),
      steps: { ...(prev?.steps ?? {}) },
      outputs: { ...(prev?.outputs ?? {}) },
    };
    // kroki, które zostaną wykonane ponownie, oraz wszystkie po nich tracą poprzedni status
    for (const s of toRun) {
      delete state.steps[s.id];
      delete state.outputs[s.id];
    }
    return state;
  }

  async #writeState(state) {
    state.updatedAt = this.now().toISOString();
    const dir = path.dirname(this.statePath);
    await mkdir(dir, { recursive: true });
    const tmp = `${this.statePath}.tmp`;
    await writeFile(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
    await rename(tmp, this.statePath);
  }

  /** Czyści katalog roboczy – tylko jeśli jest pusty lub został utworzony przez mxnb. */
  async #clean() {
    let entries;
    try {
      entries = await readdir(this.workDir);
    } catch (err) {
      if (err.code === 'ENOENT') return;
      throw err;
    }
    if (entries.length === 0) return;
    if (!entries.includes(STATE_DIR)) {
      throw new PipelineError(
        `--clean: katalog ${this.workDir} nie jest katalogiem roboczym mxnb (brak ${STATE_DIR}) – nie usuwam go. Wskaż inny katalog lub usuń go ręcznie.`,
      );
    }
    await rm(this.workDir, { recursive: true, force: true, maxRetries: 3 });
  }
}
