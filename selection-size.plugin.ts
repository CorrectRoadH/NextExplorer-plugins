const { stat } = require('node:fs/promises');

module.exports = {
  id: 'selection-size',
  label: 'Total file size',
  kind: 'file',
  multiple: true,
  async run({ paths }: { paths: string[] }) {
    let bytes = 0n;
    for (const file of paths) bytes += (await stat(file, { bigint: true })).size;
    return { text: paths.length + ' selected · ' + bytes.toLocaleString('en-US') + ' bytes' };
  },
};
