#!/bin/sh
set -eu

usage() {
  cat <<'USAGE'
Usage: sudo ./scripts/uninstall.sh [options]

Stops and removes the systemd service, the sudoers rule, and the command
symlink of the app this script belongs to. The release store, the
configuration directory, and the data directory are kept unless --purge is
given.

Options:
  --prefix DIR      installation root (default /opt/<app>)
  --config-dir DIR  configuration directory (default /etc/<app>)
  --data-dir DIR    kobato storage.data (default /var/lib/kobato; kobato only)
  --purge           also delete the release store, the configuration, and the data
  -h, --help        print this help
USAGE
}

die() {
  printf 'uninstall: %s\n' "$*" >&2
  exit 1
}

release_dir="$(cd "$(dirname "$0")/.." && pwd -P)"
app=""
if [ -f "$release_dir/manifest.json" ] && command -v node >/dev/null 2>&1; then
  app="$(node -e 'const m = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); process.stdout.write(m.layout === "kobato-release" ? m.app : "")' "$release_dir/manifest.json" 2>/dev/null || true)"
fi
[ -n "$app" ] || die "manifest.json is missing or unreadable next to scripts/; run this script from an unpacked release"
case "$app" in
  kobato | sayaka) ;;
  *) die "unsupported app in manifest.json: $app" ;;
esac

[ "$(id -u)" -eq 0 ] || die "run this script as root: sudo $0"

prefix="/opt/$app"
config_dir="/etc/$app"
data_dir=/var/lib/kobato
purge=0
while [ $# -gt 0 ]; do
  case "$1" in
    --prefix) prefix="${2:?--prefix needs a directory}"; shift 2 ;;
    --config-dir) config_dir="${2:?--config-dir needs a directory}"; shift 2 ;;
    --data-dir)
      [ "$app" = kobato ] || die "sayaka has no data directory; --data-dir applies to kobato only"
      data_dir="${2:?--data-dir needs a directory}"
      shift 2
      ;;
    --purge) purge=1; shift ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

service="$app.service"
if command -v systemctl >/dev/null 2>&1; then
  systemctl disable --now "$service" >/dev/null 2>&1 || true
fi
rm -f "/etc/systemd/system/$service" "/etc/sudoers.d/$app" "/usr/local/bin/$app"
if command -v systemctl >/dev/null 2>&1; then
  systemctl daemon-reload 2>/dev/null || true
fi
printf 'uninstall: removed %s\n' "$service"

if [ "$purge" = 1 ]; then
  rm -rf "$prefix" "$config_dir"
  [ "$app" = kobato ] && rm -rf "$data_dir"
  printf 'uninstall: removed %s and %s\n' "$prefix" "$config_dir"
else
  printf 'uninstall: kept %s and %s (use --purge to delete them)\n' "$prefix" "$config_dir"
fi
