const { realpath, statfs, opendir } = require('node:fs/promises');
const { resolve, sep, basename } = require('node:path');

type Selection = { paths: string[] };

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

// Opening an administrator-configured automount triggers the host SMB client.
// No network addresses, mount flags or credentials are accepted from the browser.
module.exports = {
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
