import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Pipeline, PipelineError } from '../../src/core/pipeline.js';

let tmp;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'mxnb pipeline '));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const readState = async (dir) =>
  JSON.parse(await readFile(path.join(dir, '.mxnb', 'state.json'), 'utf8'));

function makeSteps(calls, overrides = {}) {
  return ['a', 'b', 'c'].map((id) => ({
    id,
    title: `Krok ${id}`,
    run: overrides[id] ?? (async () => (calls.push(id), { from: id })),
  }));
}

function recordEvents(p) {
  const events = [];
  for (const name of ['step:start', 'step:progress', 'step:log', 'step:end', 'step:error']) {
    p.on(name, (e) => events.push(`${name} ${e.id}`));
  }
  return events;
}

test('kroki wykonują się po kolei, zdarzenia w poprawnej kolejności', async () => {
  const calls = [];
  const steps = makeSteps(calls, {
    b: async (ctx) => {
      calls.push('b');
      ctx.progress({ message: 'połowa', fraction: 0.5 });
      ctx.log('komunikat');
    },
  });
  const p = new Pipeline({ steps, workDir: tmp });
  const events = recordEvents(p);
  const res = await p.run();
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.deepEqual(res.executed, ['a', 'b', 'c']);
  assert.deepEqual(events, [
    'step:start a',
    'step:end a',
    'step:start b',
    'step:progress b',
    'step:log b',
    'step:end b',
    'step:start c',
    'step:end c',
  ]);
});

test('stan zapisany po każdym kroku (także przy błędzie)', async () => {
  const seen = [];
  const steps = [
    { id: 'a', title: 'A', run: async () => 'wynikA' },
    {
      id: 'b',
      title: 'B',
      run: async () => {
        // w trakcie kroku b stan zawiera już ukończony krok a
        seen.push(await readState(tmp));
        throw new Error('awaria');
      },
    },
    { id: 'c', title: 'C', run: async () => assert.fail('nie powinno się wykonać') },
  ];
  const p = new Pipeline({ steps, workDir: tmp });
  const errors = [];
  p.on('step:error', (e) => errors.push(e));
  await assert.rejects(p.run(), (err) => {
    assert.ok(err instanceof PipelineError);
    assert.equal(err.stepId, 'b');
    assert.match(err.message, /awaria/);
    return true;
  });
  assert.equal(seen[0].steps.a.status, 'done');
  assert.equal(seen[0].outputs.a, 'wynikA');
  assert.equal(seen[0].steps.b.status, 'running');
  const state = await readState(tmp);
  assert.equal(state.steps.b.status, 'failed');
  assert.equal(state.steps.b.error, 'awaria');
  assert.equal(state.steps.c, undefined);
  assert.equal(errors.length, 1);
});

test('--from wznawia od kroku i udostępnia wyniki wcześniejszych kroków', async () => {
  let fail = true;
  const calls = [];
  const steps = makeSteps(calls, {
    b: async () => {
      calls.push('b');
      if (fail) throw new Error('raz');
    },
    c: async (ctx) => {
      calls.push('c');
      return { prev: ctx.outputs.a };
    },
  });
  await assert.rejects(new Pipeline({ steps, workDir: tmp }).run());
  fail = false;
  calls.length = 0;
  const res = await new Pipeline({ steps, workDir: tmp }).run({ from: 'b' });
  assert.deepEqual(calls, ['b', 'c']);
  assert.deepEqual(res.skipped, ['a']);
  const state = await readState(tmp);
  assert.deepEqual(state.outputs.c, { prev: { from: 'a' } });
  assert.equal(state.steps.a.status, 'done');
});

test('--from z nieukończonymi wcześniejszymi krokami → błąd', async () => {
  const p = new Pipeline({ steps: makeSteps([]), workDir: tmp });
  await assert.rejects(p.run({ from: 'c' }), /wcześniejsze kroki nie zostały ukończone \(a, b\)/);
});

test('--from z nieznanym krokiem → błąd z listą kroków', async () => {
  const p = new Pipeline({ steps: makeSteps([]), workDir: tmp });
  await assert.rejects(p.run({ from: 'x' }), /Nieznany krok „x”.*a, b, c/);
});

test('--dry-run nic nie uruchamia i nie zapisuje stanu', async () => {
  const steps = makeSteps([], {
    a: () => assert.fail('a'),
    b: () => assert.fail('b'),
    c: () => assert.fail('c'),
  });
  const p = new Pipeline({ steps, workDir: path.join(tmp, 'work') });
  const events = recordEvents(p);
  const res = await p.run({ dryRun: true });
  assert.equal(res.dryRun, true);
  assert.deepEqual(res.planned, ['a', 'b', 'c']);
  assert.equal(events.length, 6);
  assert.equal(existsSync(path.join(tmp, 'work')), false);
});

test('--dry-run z --clean niczego nie usuwa', async () => {
  const work = path.join(tmp, 'work');
  await mkdir(path.join(work, '.mxnb'), { recursive: true });
  await writeFile(path.join(work, 'plik.txt'), 'x');
  await new Pipeline({ steps: makeSteps([]), workDir: work }).run({ dryRun: true, clean: true });
  assert.ok(existsSync(path.join(work, 'plik.txt')));
});

test('--clean usuwa katalog roboczy mxnb i wykonuje wszystko od nowa', async () => {
  const work = path.join(tmp, 'work');
  const calls = [];
  await new Pipeline({ steps: makeSteps(calls), workDir: work }).run();
  await writeFile(path.join(work, 'stary.txt'), 'x');
  calls.length = 0;
  await new Pipeline({ steps: makeSteps(calls), workDir: work }).run({ clean: true });
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.equal(existsSync(path.join(work, 'stary.txt')), false);
  assert.deepEqual(await readdir(work), ['.mxnb']);
});

test('--clean odmawia usunięcia katalogu, który nie jest katalogiem mxnb', async () => {
  await writeFile(path.join(tmp, 'ważny.txt'), 'x');
  const p = new Pipeline({ steps: makeSteps([]), workDir: tmp });
  await assert.rejects(p.run({ clean: true }), /nie jest katalogiem roboczym mxnb/);
  assert.ok(existsSync(path.join(tmp, 'ważny.txt')));
});

test('--from razem z --clean → błąd', async () => {
  const p = new Pipeline({ steps: makeSteps([]), workDir: tmp });
  await assert.rejects(p.run({ from: 'b', clean: true }), /nie można łączyć/);
});

test('przerwanie sygnałem zatrzymuje przed kolejnym krokiem', async () => {
  const ac = new AbortController();
  const calls = [];
  const steps = makeSteps(calls, { a: async () => (calls.push('a'), ac.abort()) });
  const p = new Pipeline({ steps, workDir: tmp });
  await assert.rejects(p.run({ signal: ac.signal }), /Przerwano/);
  assert.deepEqual(calls, ['a']);
});

test('walidacja definicji kroków', () => {
  assert.throws(() => new Pipeline({ steps: [], workDir: tmp }), /wymaga kroków/);
  const s = { id: 'a', title: 'A', run() {} };
  assert.throws(() => new Pipeline({ steps: [s, s], workDir: tmp }), /Zduplikowany/);
});

test('krok z always: true wykonuje się także przy --from od późniejszego kroku', async () => {
  const calls = [];
  const steps = makeSteps(calls);
  steps[1].always = true;
  await new Pipeline({ steps, workDir: tmp }).run();
  calls.length = 0;
  const p = new Pipeline({ steps, workDir: tmp });
  const starts = [];
  p.on('step:start', (e) => starts.push(`${e.id}:${e.index}`));
  const res = await p.run({ from: 'c' });
  assert.deepEqual(calls, ['b', 'c']);
  assert.deepEqual(res.skipped, ['a']);
  assert.deepEqual(starts, ['b:1', 'c:2']);
  const dry = await new Pipeline({ steps, workDir: tmp }).run({ from: 'c', dryRun: true });
  assert.deepEqual(dry.planned, ['b', 'c']);
});

test('krok always nie blokuje wznowienia, gdy wcześniej nie został ukończony', async () => {
  const calls = [];
  const steps = makeSteps(calls, { b: async () => (calls.push('b'), undefined) });
  steps[1].always = true;
  await new Pipeline({ steps: [steps[0]], workDir: tmp }).run();
  calls.length = 0;
  await new Pipeline({ steps, workDir: tmp }).run({ from: 'c' });
  assert.deepEqual(calls, ['b', 'c']);
});

test('ctx.steps(): stan wcześniejszych kroków w kolejności pipeline’u', async () => {
  let seen;
  const steps = makeSteps([], {
    c: async (ctx) => {
      seen = ctx.steps();
    },
  });
  await new Pipeline({ steps, workDir: tmp }).run();
  assert.deepEqual(
    seen.map((s) => [s.id, s.status]),
    [
      ['a', 'done'],
      ['b', 'done'],
      ['c', 'running'],
    ],
  );
  assert.equal(typeof seen[0].durationMs, 'number');
});

test('ctx.steps(): kroki pominięte przez --from → „skipped”, bez czasów z poprzedniego uruchomienia', async () => {
  let seen;
  const steps = makeSteps([], {
    c: async (ctx) => {
      seen = ctx.steps();
    },
  });
  const p = new Pipeline({ steps, workDir: tmp });
  await p.run();
  await p.run({ from: 'c' });
  assert.deepEqual(seen, [
    { id: 'a', title: 'Krok a', status: 'skipped' },
    { id: 'b', title: 'Krok b', status: 'skipped' },
    { id: 'c', title: 'Krok c', status: 'running', startedAt: seen[2].startedAt },
  ]);
});
