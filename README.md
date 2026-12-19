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

## SMB · Connect / Check

Install or update **SMB** in **Settings → Plugins** and choose **Configure** on the installed card. Enter a server name or IP without a scheme, the SMB port (default 445), share name, username and optional domain. A share named Books on a NAS at nas.example.com uses separate values `nas.example.com` and `Books`. Custom ports and fnOS are supported.

**Save profile** works offline. Each administrator has one saved profile. **Forget** deletes it. Enter the password and choose **Connect and browse** to test access and list folders read-only. Only connect to trusted hosts over trusted networks. Use HTTPS for NextExplorer. The server runs rclone with a temporary process environment, so trusted local administrators can inspect credentials during execution. The password is never saved in the profile. Disconnect or close the dialog to clear it. The dialog closes after five idle minutes.

This panel requires a NextExplorer release with plugin settings support and rclone with the SMB backend. Docker and Nix builds with that panel include rclone. On Debian install rclone or set RCLONE_BIN to an absolute executable path. The NAS has to be reachable from the server. No privilege or OS mount is required to browse.

### Optional Linux automount menu

On a Linux server, configure one host SMB mount per top-level volume. For example, use this systemd automount entry in `/etc/fstab`. Replace the server, share, UID and GID with the values for your installation. Create the empty mount point under the configured volume root. Keep it root-owned and non-writable when offline.

```text
//nas.example.com/books /srv/files/Books cifs credentials=/etc/nextexplorer/books.credentials,vers=3.1.1,seal,uid=1001,gid=1001,file_mode=0600,dir_mode=0700,nosuid,nodev,noexec,_netdev,x-systemd.automount,x-systemd.mount-timeout=20s 0 0
```

Install cifs-utils. Store `username=...` and `password=...` on separate lines in the root-only credentials file (0600) outside the volume tree. Reload systemd and start the corresponding automount unit. Give NextExplorer `VOLUME_ROOT=/srv/files` and `SMB_VOLUMES=Books` in its service environment and restart it. Multiple volume names are comma-separated. Never put credentials in these names.

Refresh the official source in **Settings → Plugins** and install **SMB · Connect / Check**. As an administrator, right-click a folder in a configured volume and select the action. Opening a folder triggers the host automount. The action checks the filesystem type and directory access without writing data. Browse and edit through the regular file manager with the share's permissions. The host controls reconnection and unmounting. The browser cannot supply a different server or modify the system credentials.
