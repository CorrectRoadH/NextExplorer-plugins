const { realpath, statfs, opendir } = require('node:fs/promises');
const { resolve, sep, basename } = require('node:path');

type Selection = { paths: string[] };

// The existing directory menu is limited to host-managed automounts.
function configured({ paths }: Selection): string | undefined {
  const [selected] = paths;
  if (paths.length !== 1 || resolve(selected) !== selected || process.platform !== 'linux') return;
  const root = resolve(process.env.VOLUME_ROOT || '/mnt');
  for (const name of (process.env.SMB_VOLUMES || '').split(',')) {
    if (!name || name === '.' || name === '..' || /[/\\\0]/.test(name)) continue;
    const volume = resolve(root, name);
    if (selected === volume || selected.startsWith(volume + sep)) return volume;
  }
}

const fs = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { isIP } = require('node:net');
type Profile = { host: string; port: number; user: string; domain: string; share: string };
type Settings = {
  userId: string;
  configDir: string;
  signal: AbortSignal;
  body: { action: string; profile?: Profile; password?: string; path?: string[] };
};

function segment(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 255 &&
    name !== '.' &&
    name !== '..' &&
    !/[/\\\x00-\x1f]/.test(name)
  );
}

function profileOf(raw?: Profile): Profile | undefined {
  if (!raw) return;
  const { host, port, user, domain, share } = raw;
  if (
    typeof host !== 'string' ||
    host.length > 253 ||
    (!isIP(host) &&
      !host.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)))
  )
    return;
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !user ||
    ![domain, user].every(
      (value) => typeof value === 'string' && value.length <= 255 && !/[\x00-\x1f]/.test(value)
    ) ||
    !segment(share)
  )
    return;
  return { host, port, user, domain, share };
}

function command(args: string[], signal: AbortSignal, env: Record<string, string>, input = '') {
  return new Promise<string>((ok, fail) => {
    const child = execFile(
      process.env.RCLONE_BIN || 'rclone',
      args,
      {
        signal,
        timeout: 20000,
        killSignal: 'SIGKILL',
        maxBuffer: 4 * 1024 * 1024,
        encoding: 'utf8',
        env: { PATH: process.env.PATH, RCLONE_CONFIG: '/dev/null', ...env },
      },
      (err: NodeJS.ErrnoException | null, stdout: string, stderr: string) => {
        if (!err) return ok(stdout);
        const code =
          err.code === 'ENOENT'
            ? 'missing'
            : err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
              ? 'large'
              : /LOGON_FAILURE|ACCESS_DENIED|authentication|logon failure/i.test(stderr)
                ? 'denied'
                : /BAD_NETWORK_NAME|not found|does not exist/i.test(stderr)
                  ? 'share'
                  : 'unreachable';
        fail(new Error(code));
      }
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

async function settings({ userId, configDir, body, signal }: Settings) {
  const dir = resolve(configDir, 'smb-profiles');
  const file = resolve(dir, createHash('sha256').update(userId).digest('hex') + '.json');
  if (body.action === 'load') {
    try {
      return { profile: profileOf(JSON.parse(await fs.readFile(file, 'utf8'))) };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { profile: null };
      throw e;
    }
  }
  if (body.action === 'forget') {
    await fs.rm(file, { force: true });
    return { forgotten: true };
  }
  const profile = profileOf(body.profile);
  if (!profile) return { error: 'invalid' };
  if (body.action === 'save') {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const temp = resolve(dir, randomUUID());
    try {
      await fs.writeFile(temp, JSON.stringify(profile), { mode: 0o600, flag: 'wx' });
      await fs.rename(temp, file);
    } finally {
      await fs.rm(temp, { force: true });
    }
    return { saved: true };
  }
  const { password, path = [] } = body;
  if (
    body.action !== 'list' ||
    typeof password !== 'string' ||
    !password ||
    password.length > 1024 ||
    /[\r\n\0]/.test(password) ||
    !Array.isArray(path) ||
    path.length > 64 ||
    !path.every(segment)
  )
    return { error: 'invalid' };
  const { host, port, user, domain, share } = profile;
  try {
    const pass = (await command(['obscure', '-'], signal, {}, password + '\n')).trim();
    if (!pass) return { error: 'unreachable' };
    const output = await command(
      [
        'lsjson',
        'nx:' + [share, ...path].join('/'),
        '--no-mimetype',
        '--no-modtime',
        '--retries',
        '1',
        '--low-level-retries',
        '1',
        '--contimeout',
        '8s',
        '--timeout',
        '12s',
      ],
      signal,
      {
        RCLONE_CONFIG_NX_TYPE: 'smb',
        RCLONE_CONFIG_NX_HOST: host,
        RCLONE_CONFIG_NX_PORT: String(port),
        RCLONE_CONFIG_NX_USER: user,
        RCLONE_CONFIG_NX_DOMAIN: domain || 'WORKGROUP',
        RCLONE_CONFIG_NX_PASS: pass,
      }
    );
    const rows: { Name: string; IsDir: boolean; Size: number }[] = JSON.parse(output);
    return {
      entries: rows
        .filter((row) => segment(row.Name))
        .map((row) => ({ name: row.Name, directory: row.IsDir, size: row.Size })),
    };
  } catch (e) {
    const code = (e as Error).message;
    return { error: ['missing', 'denied', 'large', 'share'].includes(code) ? code : 'unreachable' };
  }
}

module.exports = {
  settings,
  id: 'smb',
  label: 'SMB · Connect / Check',
  kind: 'directory',
  async matches(selection: Selection) {
    return !!configured(selection);
  },
  async run(selection: Selection & { signal: AbortSignal }) {
    const volume = configured(selection);
    if (!volume) return { text: 'No SMB volume configured for this folder.' };
    try {
      selection.signal.throwIfAborted();
      if ((await realpath(volume)) !== volume) throw Error();
      const dir = await opendir(volume);
      try {
        const { type } = await statfs(volume);
        // CIFS_MAGIC_NUMBER and SMB2_MAGIC_NUMBER from linux/magic.h
        if (![0xff534d42, 0xfe534d42].includes(type >>> 0)) throw Error();
        await dir.read();
        return { text: 'Connected to SMB volume ' + basename(volume) + '. Open it in Files.' };
      } finally {
        await dir.close();
      }
    } catch {
      return { text: 'SMB unavailable. Check the host mount, credentials and share permissions.' };
    }
  },
};
