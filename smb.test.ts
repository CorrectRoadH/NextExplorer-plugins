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

async function fixture(t: import('node:test').TestContext) {
  const fs = await import('node:fs/promises');
  const configDir = await fs.mkdtemp((await import('node:os')).tmpdir() + '/nx-smb-');
  t.after(() => fs.rm(configDir, { recursive: true, force: true }));
  const profile = { host: '127.0.0.1', port: 21445, share: 'Books', user: 'ctrdh', domain: '' };
  const call = (body: Record<string, unknown>, userId = 'admin') =>
    action.settings({ configDir, userId, body, signal: new AbortController().signal });
  return { configDir, profile, call };
}

test('isolates profiles, omits credentials, validates addresses and paths', async (t) => {
  const { profile, call } = await fixture(t);
  assert.deepEqual(
    await call({ action: 'save', profile: { ...profile, password: 'ignore' }, password: 'ignore' }),
    { saved: true }
  );
  assert.deepEqual(await call({ action: 'load' }), { profile });
  assert.deepEqual(await call({ action: 'load' }, 'another'), { profile: null });
  for (const change of [
    { host: 'http://evil' },
    { share: '../x' },
    { port: 65536 },
    { user: 'a\nb' },
  ]) {
    assert.deepEqual(await call({ action: 'save', profile: { ...profile, ...change } }), {
      error: 'invalid',
    });
  }
  assert.deepEqual(await call({ action: 'list', profile, path: ['..'], password: 'x' }), {
    error: 'invalid',
  });
  await call({ action: 'forget' });
  assert.deepEqual(await call({ action: 'load' }), { profile: null });
});

test(
  'isolated Samba fixture on a custom port',
  { skip: process.env.NX_SMB_FIXTURE !== '1' },
  async (t) => {
    const { profile, call } = await fixture(t);
    const list = (path: string[], password = 'fixtureOnly17') =>
      call({ action: 'list', profile, path, password });
    const result = await list([]);
    assert.deepEqual(
      result.entries?.map((entry: { name: string }) => entry.name),
      ['中文'],
      JSON.stringify(result)
    );
    assert.equal((await list(['中文'])).entries?.[0].name, 'example.txt');
    assert.ok((await list([], 'wrong')).error);
  }
);
