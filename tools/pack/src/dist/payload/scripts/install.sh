#!/bin/sh
set -eu

usage() {
  cat <<'USAGE'
Usage: sudo ./scripts/install.sh [options]

Installs the release this script belongs to under a release store
(<prefix>/releases/<app>-<version>, <prefix>/current) as a systemd service.
Running the script again from a newer release upgrades in place and keeps the
newest few releases for rollback; kobato also upgrades itself from the admin
console once installed this way.

Common options:
  --prefix DIR          installation root (default /opt/<app>)
  --config-dir DIR      configuration directory (default /etc/<app>)
  --service-user USER   system user running the service (default: kobato)
  --no-start            install without enabling or starting the service
  -h, --help            print this help

kobato options:
  --data-dir DIR        storage.data (default /var/lib/kobato)
  --host ADDR           bind address (default 127.0.0.1; sayaka forwards to it)
  --port N              listen port (default 4321)

sayaka options:
  --host ADDR           bind address (default 0.0.0.0)
  --port N              public listen port (default 4322)
  --kobato-rpc-url URL  kobato oRPC origin (default http://127.0.0.1:4321/rpc)
USAGE
}

die() {
  printf 'install: %s\n' "$*" >&2
  exit 1
}

warn() {
  printf 'install: warning: %s\n' "$*" >&2
}

KEEP_RELEASES=3

release_dir="$(cd "$(dirname "$0")/.." && pwd -P)"

[ "$(id -u)" -eq 0 ] || die "run this script as root: sudo $0"
[ -d /run/systemd/system ] || die "systemd is required (/run/systemd/system is absent)"
command -v systemctl >/dev/null 2>&1 || die "systemctl was not found in PATH"
command -v node >/dev/null 2>&1 || die "Node.js 26 or newer is required (https://nodejs.org)"
node_bin="$(command -v node)"
systemctl_bin="$(command -v systemctl)"
[ -f "$release_dir/manifest.json" ] || die "manifest.json is missing next to scripts/ — run this script from an unpacked release"

manifest_line="$(node -e '
const m = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))
if (m.layout !== "kobato-release") process.exit(1)
process.stdout.write([m.app, m.version, m.minNodeVersion].join(" "))
' "$release_dir/manifest.json")" || die "manifest.json is not a kobato release manifest"
app="${manifest_line%% *}"
rest="${manifest_line#* }"
version="${rest%% *}"
min_node="${rest#* }"
case "$app" in
  kobato | sayaka) ;;
  *) die "unsupported app in manifest.json: $app" ;;
esac

node -e '
const atLeast = (v, min) => { const a = v.split(".").map(Number); const b = min.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0) } return true }
process.exit(atLeast(process.versions.node, process.argv[1]) ? 0 : 1)
' "$min_node" || die "Node.js >= $min_node is required; $node_bin is $(node --version)"

prefix="/opt/$app"
config_dir="/etc/$app"
data_dir=""
host=""
port=""
rpc_url=""
service_user="kobato"
start=1
if [ "$app" = kobato ]; then
  data_dir=/var/lib/kobato
  host=127.0.0.1
  port=4321
else
  host=0.0.0.0
  port=4322
  rpc_url=http://127.0.0.1:4321/rpc
fi

while [ $# -gt 0 ]; do
  case "$1" in
    --prefix) prefix="${2:?--prefix needs a directory}"; shift 2 ;;
    --config-dir) config_dir="${2:?--config-dir needs a directory}"; shift 2 ;;
    --data-dir)
      [ "$app" = kobato ] || die "sayaka has no data directory; --data-dir applies to kobato only"
      data_dir="${2:?--data-dir needs a directory}"
      shift 2
      ;;
    --host) host="${2:?--host needs an address}"; shift 2 ;;
    --port) port="${2:?--port needs a number}"; shift 2 ;;
    --kobato-rpc-url) rpc_url="${2:?--kobato-rpc-url needs a URL}"; shift 2 ;;
    --service-user) service_user="${2:?--service-user needs a user name}"; shift 2 ;;
    --no-start) start=0; shift ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

case "$port" in
  '' | *[!0-9]*) die "--port must be a number, got $port" ;;
esac

service="$app.service"
releases_dir="$prefix/releases"
name="$app-$version"
target="$releases_dir/$name"
launcher="$prefix/bin/$app"
systemd_unit="/etc/systemd/system/$service"
previous_file="$prefix/.previous"

if [ -e "$prefix/current" ] && [ ! -L "$prefix/current" ]; then
  die "$prefix/current exists but is not a symlink — move it aside before installing"
fi

if [ "$service_user" != root ] && ! id -u "$service_user" >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir "$prefix" --shell /usr/sbin/nologin "$service_user" ||
    die "could not create the $service_user system user"
fi
service_group="$(id -gn "$service_user")"

mkdir -p "$prefix" "$releases_dir" "$config_dir"
if [ "$app" = kobato ]; then
  mkdir -p "$data_dir"
fi

printf 'install: installing %s %s to %s\n' "$app" "$version" "$target"
staging="$releases_dir/.staging-install-$$"
rm -rf "$staging"
cp -a "$release_dir" "$staging"
replaced=""
if [ -e "$target" ]; then
  replaced="$releases_dir/$name.replaced-$$"
  mv "$target" "$replaced"
fi
if ! mv "$staging" "$target"; then
  if [ -n "$replaced" ]; then
    mv "$replaced" "$target"
  fi
  die "could not move the staged release into place at $target"
fi
touch "$target"
chown -R root:root "$target"
chmod 755 "$target/bin/$app" "$target/scripts/install.sh" "$target/scripts/uninstall.sh"
if [ "$app" = kobato ] && [ "$service_user" != root ]; then
  chown -R "$service_user:$service_group" "$releases_dir"
fi

previous_name=""
if [ -L "$prefix/current" ]; then
  previous_name="$(basename "$(readlink "$prefix/current")")"
fi
if [ -n "$previous_name" ] && [ "$previous_name" != "$name" ]; then
  printf '{"name":"%s"}\n' "$previous_name" > "$previous_file"
fi
ln -sfn "releases/$name" "$prefix/current"

pinned_previous=""
if [ -f "$previous_file" ]; then
  pinned_previous="$(node -e '
const m = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))
process.stdout.write(typeof m.name === "string" ? m.name : "")
' "$previous_file" 2>/dev/null || true)"
fi
index=0
for entry in $(ls -1t "$releases_dir"); do
  case "$entry" in
    .*|*.replaced-*) continue ;;
  esac
  [ -f "$releases_dir/$entry/manifest.json" ] || continue
  index=$((index + 1))
  if [ "$index" -le "$KEEP_RELEASES" ] || [ "$entry" = "$pinned_previous" ]; then
    continue
  fi
  if rm -rf "$releases_dir/$entry"; then
    printf 'install: removed superseded release %s\n' "$entry"
  else
    warn "could not remove the superseded release $entry"
  fi
done
rm -rf "$releases_dir"/.staging-install-* "$releases_dir"/*.replaced-*

mkdir -p "$prefix/bin"
ln -sfn "../current/bin/$app" "$launcher"
mkdir -p /usr/local/bin
ln -sfn "$launcher" "/usr/local/bin/$app"

chown "$service_user:$service_group" "$prefix" "$releases_dir" 2>/dev/null || true
chmod 755 "$prefix" "$releases_dir"

if [ "$app" = kobato ]; then
  config_file="$config_dir/kobato.config.json"
  if [ ! -f "$config_file" ]; then
    (umask 077 && node -e '
const random = () => require("node:crypto").randomBytes(32).toString("hex")
const [host, port, dataDir] = process.argv.slice(1)
process.stdout.write(JSON.stringify({
  server: { host, port: Number(port), loggingLevel: "info" },
  security: { sessionSecret: random(), encryptionKey: random(), trustedProxies: [] },
  storage: { data: dataDir, database: "", analyticsDatabase: "", defaultFont: "" },
}, null, 2) + "\n")
' "$host" "$port" "$data_dir" > "$config_file")
    printf 'install: wrote %s with generated secrets\n' "$config_file"
  fi
  chown "$service_user:$service_group" "$config_dir" "$config_file"
  chmod 750 "$config_dir"
  chmod 600 "$config_file"
  chown -R "$service_user:$service_group" "$data_dir"
else
  env_file="$config_dir/sayaka.env"
  if [ ! -f "$env_file" ]; then
    (umask 027 && printf 'SAYAKA_HOST=%s\nSAYAKA_PORT=%s\nSAYAKA_KOBATO_RPC_URL=%s\n' "$host" "$port" "$rpc_url" > "$env_file")
    printf 'install: wrote %s\n' "$env_file"
  fi
  chown "root:$service_group" "$env_file"
  chmod 640 "$env_file"
fi

UNIT_NODE_BIN="$node_bin" UNIT_PREFIX="$prefix" UNIT_CONFIG_DIR="$config_dir" UNIT_DATA_DIR="${data_dir:-$prefix}" \
  UNIT_SERVICE_USER="$service_user" UNIT_SERVICE_GROUP="$service_group" UNIT_SERVICE="$service" \
  node -e '
const fs = require("node:fs")
const [template, output] = process.argv.slice(1)
const unit = fs.readFileSync(template, "utf8").replace(/@([A-Z_]+)@/g, (match, key) => {
  const value = process.env["UNIT_" + key]
  if (value === undefined) throw new Error("unresolved placeholder " + match)
  return value
})
if (/@[A-Z_]+@/.test(unit)) throw new Error("unresolved placeholder remains in " + template)
fs.writeFileSync(output, unit)
' "$release_dir/systemd/$service" "$systemd_unit"
chmod 644 "$systemd_unit"

if [ "$app" = kobato ] && [ "$service_user" != root ]; then
  if [ -d /etc/sudoers.d ] && command -v visudo >/dev/null 2>&1; then
    sudoers_tmp="/etc/sudoers.d/.$app.$$"
    printf '%s ALL=(root) NOPASSWD: %s restart %s\n' "$service_user" "$systemctl_bin" "$service" > "$sudoers_tmp"
    if visudo -cf "$sudoers_tmp" >/dev/null 2>&1; then
      chmod 440 "$sudoers_tmp"
      mv "$sudoers_tmp" "/etc/sudoers.d/$app"
    else
      rm -f "$sudoers_tmp"
      warn "the sudoers rule for self-update did not validate; after a self-update the service restarts through the unit's Restart=always instead of systemctl"
    fi
  else
    warn "/etc/sudoers.d or visudo is absent; after a self-update the service restarts through the unit's Restart=always instead of systemctl"
  fi
  command -v sudo >/dev/null 2>&1 || warn "sudo is not installed; after a self-update the service restarts through the unit's Restart=always instead of systemctl"
fi

systemctl daemon-reload
if [ "$start" = 1 ]; then
  systemctl enable "$service" >/dev/null 2>&1 || warn "could not enable $service"
  systemctl restart "$service"
  printf 'install: %s enabled and started\n' "$service"
else
  printf 'install: %s installed without starting (--no-start)\n' "$service"
fi

printf 'install: %s %s is active at %s/current\n' "$app" "$version" "$prefix"
printf 'install: logs: journalctl -u %s\n' "$service"
if [ "$app" = kobato ]; then
  printf 'install: the setup token is printed once by journalctl -u %s\n' "$service"
fi
