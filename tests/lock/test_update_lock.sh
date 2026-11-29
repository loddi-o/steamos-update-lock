#!/usr/bin/env bash
# Tests for the update-lock CLI on a fake root (UPDATE_LOCK_ROOT): the real system is never touched.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CLI="$HERE/../../lock/update-lock"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
export UPDATE_LOCK_ROOT="$T"
fail=0; n=0
ok()   { n=$((n+1)); echo "ok $n - $1"; }
bad()  { n=$((n+1)); fail=1; echo "NOT OK $n - $1"; }
check(){ if eval "$2"; then ok "$1"; else bad "$1"; fi; }
js()   { bash "$CLI" status --json | python3 -I -c "import sys,json; print(json.load(sys.stdin)['$1'])"; }

mkdir -p "$T/etc/steamos-atomupd" "$T/home/deck/.local/bin"
cat >"$T/etc/steamos-atomupd/manifest.json" <<'EOF'
{
  "product": "steamos",
  "variant": "steamdeck",
  "default_update_branch": "stable",
  "version": "3.9.5",
  "buildid": "20261023.100"
}
EOF
printf '[Choices]\nVariant=steamdeck\nBranch=beta\n' >"$T/etc/steamos-atomupd/preferences.conf"

check "status before install: not installed" '[ "$(js installed)" = False ] && [ "$(js state)" = not-installed ] && [ "$(js healthy)" = False ]'
check "status --json is valid JSON" 'bash "$CLI" status --json | python3 -I -m json.tool >/dev/null'

bash "$CLI" install 2>/dev/null
check "install copies the CLI" '[ -x "$T/etc/steamos-update-lock/update-lock" ]'
check "install writes the systemd unit" 'grep -q "enforce --boot" "$T/etc/systemd/system/steamos-update-lock.service"'
check "install enables the service" '[ "$(js service_enabled)" = True ]'
check "initial state is locked" '[ "$(js state)" = locked ] && [ "$(js locked)" = True ]'
check "mandatory D-Bus policy present" 'grep -q "context=\"mandatory\"" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "policy denies CheckForUpdates and StartUpdate" 'grep -q "send_member=\"CheckForUpdates\"" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf" && grep -q "send_member=\"StartUpdate\"" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "policy does NOT deny GetBuilds" '! grep -q GetBuilds "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "policy XML is well-formed" 'python3 -I -c "import xml.dom.minidom,sys; xml.dom.minidom.parse(sys.argv[1])" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "polkit rule present" 'grep -q "polkit.Result.NO" "$T/etc/polkit-1/rules.d/00-steamos-update-lock.rules"'
check "convenience symlink for deck" '[ -L "$T/home/deck/.local/bin/update-lock" ]'
check "version and branch are read" '[ "$(js os_version)" = 3.9.5 ] && [ "$(js buildid)" = 20261023.100 ] && [ "$(js branch)" = beta ]'
check "consistent" '[ "$(js healthy)" = True ]'

bash "$CLI" unlock 2>/dev/null
check "unlock: state unlocked" '[ "$(js state)" = unlocked ] && [ "$(js locked)" = False ]'
check "unlock removes the layers" '[ ! -e "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf" ] && [ ! -e "$T/etc/polkit-1/rules.d/00-steamos-update-lock.rules" ]'
check "unlock is consistent" '[ "$(js healthy)" = True ]'

bash "$CLI" lock 2>/dev/null
check "lock: locked again" '[ "$(js locked)" = True ]'

rm -f "$T/etc/polkit-1/rules.d/00-steamos-update-lock.rules"
check "tampering detected (inconsistent)" '[ "$(js healthy)" = False ] && [ "$(js locked)" = False ]'
bash "$CLI" enforce --boot 2>/dev/null
check "enforce repairs the missing layer" '[ "$(js locked)" = True ] && [ "$(js healthy)" = True ]'

echo "tampered" >"$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"
bash "$CLI" enforce 2>/dev/null
check "enforce rewrites a tampered file" 'grep -q mandatory "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'

sed -i 's/generated automatically/old comment/' "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"
check "different comments still count as an active layer" '[ "$(js dbus_layer)" = True ]'
bash "$CLI" enforce 2>/dev/null
check "enforce normalises the file to the current version" 'grep -q "generated automatically" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'

bash "$CLI" unlock --temporary 5 2>/dev/null
check "temporary unlock: state stays locked" '[ "$(js state)" = locked ] && [ "$(js temporary_unlock)" = True ]'
check "temporary unlock: layers removed" '[ "$(js locked)" = False ] && [ "$(js healthy)" = True ]'
bash "$CLI" enforce 2>/dev/null
check "enforce does not re-lock during a temporary unlock" '[ "$(js locked)" = False ]'
bash "$CLI" relock 2>/dev/null
check "relock locks again" '[ "$(js locked)" = True ] && [ "$(js temporary_unlock)" = False ]'

bash "$CLI" unlock --temporary 5 2>/dev/null
bash "$CLI" enforce --boot 2>/dev/null
check "a temporary unlock expires at boot" '[ "$(js locked)" = True ]'

check "invalid minutes rejected" '! bash "$CLI" unlock --temporary abc 2>/dev/null'

echo "garbage" >"$T/etc/steamos-update-lock/state"
check "corrupted state => locked" '[ "$(js state)" = locked ]'

chmod 000 "$T/etc/polkit-1/rules.d"
check "unreadable polkit dir => layer unknown, still consistent" '[ "$(js polkit_layer)" = None ] && [ "$(js locked)" = True ] && [ "$(js healthy)" = True ]'
chmod 755 "$T/etc/polkit-1/rules.d"

bash "$CLI" uninstall 2>/dev/null
check "uninstall removes everything" '[ ! -e "$T/etc/steamos-update-lock" ] && [ ! -e "$T/etc/systemd/system/steamos-update-lock.service" ] && [ ! -e "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf" ] && [ ! -L "$T/home/deck/.local/bin/update-lock" ]'

echo "1..$n"
exit $fail
