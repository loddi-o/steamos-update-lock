#!/usr/bin/env bash
# Test della CLI update-lock su una radice finta (UPDATE_LOCK_ROOT): non tocca il sistema.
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

check "status prima dell'installazione: non installato" '[ "$(js installed)" = False ] && [ "$(js state)" = not-installed ] && [ "$(js healthy)" = False ]'
check "status --json è JSON valido" 'bash "$CLI" status --json | python3 -I -m json.tool >/dev/null'

bash "$CLI" install 2>/dev/null
check "install copia la CLI" '[ -x "$T/etc/steamos-update-lock/update-lock" ]'
check "install crea l'unit systemd" 'grep -q "enforce --boot" "$T/etc/systemd/system/steamos-update-lock.service"'
check "install abilita il servizio" '[ "$(js service_enabled)" = True ]'
check "stato iniziale bloccato" '[ "$(js state)" = locked ] && [ "$(js locked)" = True ]'
check "policy D-Bus mandatory presente" 'grep -q "context=\"mandatory\"" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "policy nega CheckForUpdates e StartUpdate" 'grep -q "send_member=\"CheckForUpdates\"" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf" && grep -q "send_member=\"StartUpdate\"" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "policy NON nega GetBuilds" '! grep -q GetBuilds "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "XML della policy ben formato" 'python3 -I -c "import xml.dom.minidom,sys; xml.dom.minidom.parse(sys.argv[1])" "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'
check "regola polkit presente" 'grep -q "polkit.Result.NO" "$T/etc/polkit-1/rules.d/00-steamos-update-lock.rules"'
check "link comodo per deck" '[ -L "$T/home/deck/.local/bin/update-lock" ]'
check "versione e ramo letti" '[ "$(js os_version)" = 3.9.5 ] && [ "$(js buildid)" = 20261023.100 ] && [ "$(js branch)" = beta ]'
check "coerente" '[ "$(js healthy)" = True ]'

bash "$CLI" unlock 2>/dev/null
check "unlock: stato sbloccato" '[ "$(js state)" = unlocked ] && [ "$(js locked)" = False ]'
check "unlock rimuove i livelli" '[ ! -e "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf" ] && [ ! -e "$T/etc/polkit-1/rules.d/00-steamos-update-lock.rules" ]'
check "unlock coerente" '[ "$(js healthy)" = True ]'

bash "$CLI" lock 2>/dev/null
check "lock: di nuovo bloccato" '[ "$(js locked)" = True ]'

rm -f "$T/etc/polkit-1/rules.d/00-steamos-update-lock.rules"
check "manomissione rilevata (non coerente)" '[ "$(js healthy)" = False ] && [ "$(js locked)" = False ]'
bash "$CLI" enforce --boot 2>/dev/null
check "enforce ripara il livello mancante" '[ "$(js locked)" = True ] && [ "$(js healthy)" = True ]'

echo "manomesso" >"$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"
bash "$CLI" enforce 2>/dev/null
check "enforce riscrive un file alterato" 'grep -q mandatory "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf"'

bash "$CLI" unlock --temporary 5 2>/dev/null
check "sblocco temporaneo: stato resta locked" '[ "$(js state)" = locked ] && [ "$(js temporary_unlock)" = True ]'
check "sblocco temporaneo: livelli rimossi" '[ "$(js locked)" = False ] && [ "$(js healthy)" = True ]'
bash "$CLI" enforce 2>/dev/null
check "enforce non ri-blocca durante lo sblocco temporaneo" '[ "$(js locked)" = False ]'
bash "$CLI" relock 2>/dev/null
check "relock ri-blocca" '[ "$(js locked)" = True ] && [ "$(js temporary_unlock)" = False ]'

bash "$CLI" unlock --temporary 5 2>/dev/null
bash "$CLI" enforce --boot 2>/dev/null
check "al boot lo sblocco temporaneo decade" '[ "$(js locked)" = True ]'

check "minuti non validi rifiutati" '! bash "$CLI" unlock --temporary abc 2>/dev/null'

echo "garbage" >"$T/etc/steamos-update-lock/state"
check "stato corrotto => bloccato" '[ "$(js state)" = locked ]'

bash "$CLI" uninstall 2>/dev/null
check "uninstall rimuove tutto" '[ ! -e "$T/etc/steamos-update-lock" ] && [ ! -e "$T/etc/systemd/system/steamos-update-lock.service" ] && [ ! -e "$T/etc/dbus-1/system.d/zz-steamos-update-lock.conf" ] && [ ! -L "$T/home/deck/.local/bin/update-lock" ]'

echo "1..$n"
exit $fail
