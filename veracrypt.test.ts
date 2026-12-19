const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { randomBytes } = require('node:crypto');
const plugin = require('./veracrypt.plugin.ts');

test('VeraCrypt CLI interoperability with a fresh standard file volume', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nx-vc-'));
  try {
    const file = join(dir, 'test volume.hc');
    const password = randomBytes(16).toString('hex');
    execFileSync(
      'veracrypt',
      [
        '-t',
        '--non-interactive',
        '--stdin',
        '--create',
        file,
        '--volume-type=normal',
        '--size=4M',
        '--encryption=AES',
        '--hash=SHA-512',
        '--filesystem=none',
        '--pim=0',
        '--keyfiles=',
        '--random-source=/dev/urandom',
      ],
      { input: password + '\n', timeout: 60000 }
    );
    const original = readFileSync(file);
    const inspect = (input: string) => plugin.run({ paths: [file], input });
    assert.equal((await inspect('')).password, true);
    assert.equal((await inspect(password + '\n')).password, true);
    assert.equal((await inspect('incorrect')).password, true);
    const result = await inspect(password);
    assert.match(result.text, /volume verified/);
    assert.match(result.text, /Cipher chain: aes/);
    assert.ok(!result.text.includes(file) && !result.text.includes(password));
    assert.deepEqual(readFileSync(file), original);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
