# NextExplorer plugins

The default public source for [NextExplorer](https://github.com/CorrectRoadH/NextExplorer).
Right-click one file as an administrator and choose **SHA-256** to stream its checksum locally.
Files of 16 MiB or larger run in **Background tasks** on servers supporting the task API. Reopen the task to view the digest.
The app ships a pinned copy. Do not mount a second copy with the same ID.

Only install reviewed TypeScript. Plugins execute with the privileges of the server.

In **Settings → Plugins**, refresh this source and install **Total file size** to sum up to 20 selected files. The catalog in plugins.json pins the SHA-256 of each standalone action.

## VeraCrypt · Inspect volume

Refresh the default source in **Settings → Plugins → Sources** and install **VeraCrypt · Inspect volume**. Right-click one standard `.hc` file and enter its password. The plugin displays volume and cipher information without mounting the filesystem. It supports the default PIM and no keyfiles. It does not check file contents or handle hidden or system volumes.

The Linux runtime running NextExplorer needs [cryptsetup](https://gitlab.com/cryptsetup/cryptsetup) with VeraCrypt support and access to the required kernel crypto interface. A host installation alone is insufficient for Docker. The stock NextExplorer image does not include this dependency. Leave the plugin disabled where unsupported. No host control service is required for native installations.

The action uses `cryptsetup tcryptDump --veracrypt` and sends the password once over stdin. Only use it over HTTPS on a trusted server. To test interoperability on Linux, install the [official VeraCrypt CLI](https://veracrypt.io/en/Command%20Line%20Usage%20for%20Unix.html), cryptsetup and Node 26, then run `node --test veracrypt.test.ts`. The test creates and removes a temporary volume.
