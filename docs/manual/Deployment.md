# Deployment

Kobato ships as two Node.js release tarballs — `kobato-linux-<arch>.tar.gz` (the backend: the admin workspace, the oRPC
transport, the databases, and the native libraries) and `sayaka-linux-<arch>.tar.gz` (the public site), each with a
`.sha256` sidecar. You provide Node.js 26 or newer; the tarballs carry everything else, including the native dynamic
libraries for the target. Upgrading Node.js never requires a new release, and a new release never requires a new Node.

Targets: `linux-x64` and `linux-arm64` (glibc). Each release is built on its own architecture, so the native libraries
always match the target.

- `kobato` binds a private address (default `127.0.0.1:4321`) and serves `/rpc/*`, `/health`, `/ready`, and the admin
  workspace under `/admin/*`.
- `sayaka` is the only listener a browser needs: it serves every public document and resource and forwards `/rpc/*`,
  `/admin/*`, and `/editor/*` to kobato.

## Install from a release

Download both archives for your platform from the [latest release](https://github.com/syhily/kobato/releases/latest),
verify, unpack, and run each release's installer as root:

```bash
sha256sum -c kobato-linux-x64.tar.gz.sha256 sayaka-linux-x64.tar.gz.sha256
tar -xzf kobato-linux-x64.tar.gz
tar -xzf sayaka-linux-x64.tar.gz
sudo ./kobato-1.0.0/scripts/install.sh
sudo ./sayaka-1.0.0/scripts/install.sh
```

`install.sh` is a `/bin/sh` script that needs systemd, GNU coreutils, and Node.js 26+ on `PATH`:

1. Checks the Node.js version against the release manifest.
2. Copies the release to `/opt/kobato/releases/kobato-<version>` (sayaka: `/opt/sayaka/releases/sayaka-<version>`),
   records the release `current` pointed at, switches `current` to the new release, and removes releases beyond the
   three most recently activated (the previous one is always kept).
3. Links `kobato` and `sayaka` into `/usr/local/bin`.
4. Creates the `kobato` system user, `/var/lib/kobato` (kobato's data), and `/etc/kobato` / `/etc/sayaka`.
5. On first install writes `/etc/kobato/kobato.config.json` with generated secrets (never overwritten afterwards) and
   `/etc/sayaka/sayaka.env`.
6. Renders `kobato.service` and `sayaka.service` with the absolute path of the `node` it found, enables and restarts
   them. For kobato the installer also writes a sudoers rule (`/etc/sudoers.d/kobato`) letting the service user run
   exactly `systemctl restart kobato.service` — that is how the admin console restarts the backend after a self-update;
   without it (no `visudo` on the host) the updated process still comes back through the unit's `Restart=always`, and a
   root service user calls `systemctl` directly.

Options: `--prefix DIR`, `--config-dir DIR`, `--data-dir DIR`, `--port N`, `--host ADDR`, `--service-user USER` (default
`kobato`; `root` skips the sudoers rule), `--no-start`; sayaka also takes `--kobato-rpc-url URL` (default
`http://127.0.0.1:4321/rpc`). Run `install.sh --help` for the full list.

Once kobato is up, open `/admin/setup` through sayaka and enter the setup token printed in the console (it stays valid
until the first admin is created). The token is in `journalctl -u kobato`.

### Running without systemd

Unpack anywhere and run the launcher — `./kobato-1.0.0/bin/kobato` (or `sayaka`) — from a directory that may hold
`./kobato.config.json` and `./data`. This form cannot self-update from the admin console (`kobato doctor` reports
`update.gate.notManaged`); upgrade by unpacking the new release next to it.

## Topology

Browsers talk to **sayaka only**: it serves every public document, feed, sitemap, image, and storage object, and proxies
the workspace (`/admin/*`, `/editor/*`) and the oRPC transport (`/rpc/*`) to kobato. kobato can therefore sit on a
private address or loopback interface — nothing else needs to reach it. Configure sayaka with
`SAYAKA_KOBATO_RPC_URL=http://<kobato-host>:<port>/rpc`, and keep kobato's `server.host` off the public internet.

kobato must honor the visitor address sayaka forwards. sayaka derives it from the peer address and re-derives
`X-Forwarded-For` itself, so when the two run on the SAME host (the default loopback topology) kobato's loopback peer is
trusted automatically. When sayaka runs on a DIFFERENT host, add sayaka's host to kobato's `security.trustedProxies` —
otherwise kobato keys every per-IP rate limit on sayaka's address instead of the visitor's.

## Release layout

```
/opt/kobato/
├── current -> releases/kobato-1.0.0
├── releases/
│   ├── kobato-1.0.0/            the unpacked release
│   └── kobato-0.9.9/            kept for rollback (the three most recently activated releases are kept)
├── .previous                    the release the last activation or rollback replaced
└── bin/kobato -> ../current/bin/kobato
```

A kobato release directory holds `manifest.json` (version, target, Node floor, and the sha256 of every file —
`kobato doctor` verifies the installation against it), `server/` (the backend bundle), `client/` (the workspace SPA),
`drizzle/` (migrations), `observability/` (the dashboards and the privacy pipeline), `natives/` (only the dynamic
libraries: the sharp, canvas, DuckDB, and fonts bindings), `bin/kobato`, `scripts/`, and `systemd/kobato.service`. A
sayaka release holds `server/`, `client/`, the manifest, its launcher, scripts, and unit.

Configuration and data never live inside a release directory, so an upgrade keeps them:
`/etc/kobato/kobato.config.json`, `/etc/sayaka/sayaka.env`, `/var/lib/kobato`.

## sayaka environment variables

| Variable                 | Meaning                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| `SAYAKA_HOST`            | Listen host (default `0.0.0.0`)                                            |
| `SAYAKA_PORT`            | Listen port (default `4322`)                                               |
| `SAYAKA_KOBATO_RPC_URL`  | kobato's oRPC origin, e.g. `http://127.0.0.1:4321/rpc` (required)          |
| `SAYAKA_TRUSTED_PROXIES` | Comma-separated proxies in front of sayaka (same CIDR grammar as kobato's) |

## kobato configuration

`kobato.config.json` (see [Configuration](Configuration.md)) is created with defaults when missing. The unit passes
`--config /etc/kobato/kobato.config.json` explicitly. `__`-style environment variables override config values and are
written back into the file:

```ini
Environment=storage__data=/var/lib/kobato
```

Database migrations run automatically at kobato boot. The native libraries load straight from the release's `natives/`
directory through the bundled binding locator; there is no `node_modules`, no cache directory, and no first-run
extraction.

## Command-line reference

| Command                               | Effect                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `kobato`                              | Start the backend server                                                                                                 |
| `sayaka`                              | Start the public-site server                                                                                             |
| `kobato --version`, `-v`              | Print the version and exit                                                                                               |
| `kobato --help`, `-h`                 | Print the full help and exit                                                                                             |
| `kobato --config <path>`, `-c <path>` | Use an explicit config file                                                                                              |
| `kobato doctor [--json]`              | Node floor, release integrity, native libraries, Intl data, config validation, self-update readiness; exits 1 on failure |
| `kobato rollback`                     | Point `current` back at the previous release; restart the service afterwards (`sudo systemctl restart kobato`)           |

## Updates

**kobato** self-updates from the admin console (below) or by running the new release's `install.sh`, which switches
`current`, records the previous release, and restarts the service.

**sayaka** has no self-update surface: run the new release's `install.sh` (it restarts `sayaka.service`). Keep the pair
on the same release version.

### Self-update (kobato)

From a managed installation (`install.sh`, Linux x64/arm64, outside a container, writable release store, non-`-dev`
build) open the version dialog → 检查更新 → 立即更新. kobato downloads `kobato-linux-<arch>.tar.gz` and its checksum for
the latest GitHub release, verifies the archive hash, extracts it with its own reader, verifies every file against the
release manifest and the Node floor, moves it into `releases/`, switches `current`, prunes releases beyond the three
most recently activated (the previous one is always kept), and keeps the replaced release as the rollback target. It
then restarts: through `systemctl` when the sudoers rule allows it, otherwise by exiting so the unit's `Restart=always`
starts the new release (a managed release running outside any unit respawns in process). A mirror can replace the GitHub
lookup with `KOBATO_UPDATE_FEED`, a JSON document `{ tagName, htmlUrl, assetsBaseUrl }`.

If an update misbehaves, run `sudo kobato rollback` and `sudo systemctl restart kobato`. The update gate and its reasons
are listed by `kobato doctor`.

## Uninstall

`sudo /opt/kobato/current/scripts/uninstall.sh [--purge]` stops and removes the service, the sudoers rule, and the
command symlink; configuration, data, and the release store are kept unless `--purge` is given. The same script
uninstalls sayaka.

## Backups

The admin console's backup job packs the content database, the analytics sidecar, and the effective `kobato.config.json`
into a single `.tar.gz` archive (optional password encryption). Legacy content-only `.db.gz` archives stay restorable.

## Building from source

```bash
pnpm --filter @kobato/fonts run build   # once per machine: the Rust addon the release ships
pnpm run dist:build                     # → dist/kobato-<platform>-<arch>.tar.gz + dist/sayaka-<platform>-<arch>.tar.gz
```

`dist:build` runs `pnpm run build`, stages each app, collects the native closure from the installed tree, writes the
manifest, checks the server bundles (no unshipped relative import, no browser telemetry, no undefined build global), and
writes the tarballs and their sidecars; each tarball is budgeted at 96 MB. Build on the delivery target's platform and
architecture — pnpm installs the runner's native packages. Companion verification suites: `pnpm run dist:smoke` (unpacks
the tarballs, runs the launchers, `doctor`, the native and worker probes, then the managed pair with its HTTP checks),
`pnpm run dist:e2e` (the e2e suites over the booted pair plus, on a systemd Linux host with sudo, an install → upgrade →
rollback → uninstall leg), and `pnpm run dist:browser` (the Playwright journeys over the booted pair).
