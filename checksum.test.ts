import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import action from './checksum.plugin.ts';

test('queues large files, streams progress and honours cancellation', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'checksum-'));
  t.after(() => rm(dir, { recursive: true }));
  const paths = [join(dir, 'sample')];
  await writeFile(paths[0], 'abc');
  assert.equal(action.background('', [3]), false);
  assert.equal(action.background('', [16 * 1024 ** 2]), true);
  const events = [];
  const result = await action.run({
    paths,
    signal: new AbortController().signal,
    report: (event) => events.push(event),
  });
  assert.equal(result.text, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(events.at(-1).percent, 100);
  await assert.rejects(action.run({ paths, signal: AbortSignal.abort() }), { name: 'AbortError' });
});
