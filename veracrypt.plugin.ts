const { execFile } = require('node:child_process');
const { isAbsolute } = require('node:path');

module.exports = {
  id: 'veracrypt',
  label: 'VeraCrypt · Inspect volume',
  kind: 'file',
  extensions: ['.hc'],
  async run({ paths, input }: { paths: string[]; input: string }) {
    if (paths.length !== 1 || !isAbsolute(paths[0])) throw Error('Expected one local file');
    if (!input)
      return {
        text: 'Enter the volume password. Standard volumes only, default PIM, no keyfiles. The file will not be mounted.',
        password: true,
      };
    if (/[\r\n\0]/.test(input) || Buffer.byteLength(input) > 128)
      return {
        text: 'Enter a single password of up to 128 bytes without line breaks or NUL.',
        password: true,
      };

    try {
      const output = await new Promise<string>((resolve, reject) => {
        const child = execFile(
          'cryptsetup',
          ['tcryptDump', '--veracrypt', '--tries=1', paths[0]],
          {
            env: { PATH: process.env.PATH, LC_ALL: 'C' },
            timeout: 60000,
            maxBuffer: 16384,
            killSignal: 'SIGKILL',
          },
          (error: NodeJS.ErrnoException | null, stdout: string, stderr: string) => {
            if (stderr.includes('Required kernel crypto interface not available'))
              return reject(new Error('kernel'));
            if (error) return reject(error);
            resolve(stdout);
          }
        );
        child.stdin.on('error', () => {
          /* execFile reports startup and early exit errors. */
        });
        child.stdin.end(input + '\n');
      });
      const header = 'VERACRYPT header information for ' + paths[0] + '\n';
      if (!output.startsWith(header)) return { text: 'Unsupported volume format.' };
      const fields = output
        .slice(header.length)
        .split('\n')
        .filter((line) =>
          /^(Volume size|Sector size|PBKDF2 hash|Cipher chain|Cipher mode):/.test(line)
        )
        .map((line) => line.replace(/:\s+/, ': '));
      return { text: ['VeraCrypt volume verified (read-only).', ...fields].join('\n') };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return { text: 'Install cryptsetup in the NextExplorer runtime.' };
      if (error instanceof Error && error.message === 'kernel')
        return { text: 'The runtime lacks kernel crypto support required by cryptsetup.' };
      return {
        text: 'Cannot open this volume. Check the password, format and file access.',
        password: true,
      };
    }
  },
};
