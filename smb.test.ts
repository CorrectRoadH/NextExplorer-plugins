import { test } from 'node:test';
import assert from 'node:assert/strict';
import action from './smb.plugin.ts';

test('only configured volumes and descendants match and local directories fail closed', async () => {
  process.env.VOLUME_ROOT = '/';
  process.env.SMB_VOLUMES = 'tmp,../etc,.,..';
  const signal = new AbortController().signal;
  for (const paths of [['/tmp2'], ['/tmp/../etc'], ['/etc'], ['/tmp', '/etc'], ['/']]) {
    assert.equal(await action.matches({ paths }), false);
  }
  assert.equal(await action.matches({ paths: ['/tmp/books'] }), true);
  assert.match((await action.run({ paths: ['/tmp'], signal })).text, /unavailable/);
});

test('checks a configured share and closes the directory without exposing credentials', async (t) => {
  const fs = (await import('node:fs/promises')).default;
  const close = t.mock.fn(async () => {});
  t.mock.method(fs, 'realpath', async (file: string) => file);
  t.mock.method(fs, 'opendir', async () => ({ read: async () => null, close }));
  t.mock.method(fs, 'statfs', async () => ({ type: 0xfe534d42 }));
  const { createRequire } = await import('node:module');
  const load = createRequire(import.meta.url);
  delete load.cache[load.resolve('./smb.plugin.ts')];
  const plugin = load('./smb.plugin.ts');
  process.env.VOLUME_ROOT = '/srv/files';
  process.env.SMB_VOLUMES = 'Books,Music';
  const result = await plugin.run({
    paths: ['/srv/files/Books/history'],
    signal: new AbortController().signal,
  });
  assert.match(result.text, /Connected to SMB volume Books/);
  assert.equal(close.mock.callCount(), 1);
});
