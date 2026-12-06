#!/usr/bin/env bash
# converge - bring this server to the state the relay needs, from whatever
# state it is in.
#
# A timer runs it as root every few minutes, right after pulling this
# repository. Each step looks first and acts only when something is missing
# or has changed, so running it again costs nothing. Nobody logs in to this
# server: a fix is a commit to relay/, and the server picks it up by itself.
#
# It holds no secret. The only key it handles is the app's public one, which
# it reads out of the app's own config file.
set -u
set -o pipefail
export HOME=/root DEBIAN_FRONTEND=noninteractive
umask 022

REPO=${WA_REPO:-/opt/wa-relay}
APP=$REPO/relay
STATE=${WA_STATE:-/var/lib/wa-relay-setup}
ETC=${WA_ETC:-/etc}
SB=https://frxjedjcfzybflorlyvp.supabase.co
FN=$SB/functions/v1/wa
APT="apt-get -o DPkg::Lock::Timeout=300 -y"
mkdir -p "$STATE"

# Where a run got to is said twice, and neither needs a login: on the
# server's own screen (the provider's console shows it), and as one line in
# the function's log. The log line carries a stage name and nothing else, and
# is sent only when the stage changes.
last_lines() {
  command -v node >/dev/null 2>&1 || return 0
  journalctl -u wa-relay -n 6 --no-pager -o cat 2>/dev/null | node -e '
    require("readline").createInterface({ input: process.stdin }).on("line", (l) => {
      try { const j = JSON.parse(l); console.log("  " + (j.msg || "") + (j.err ? " - " + j.err : "")); }
      catch (e) { console.log("  " + l); }
    });' 2>/dev/null | cut -c1-110
}
show() {
  mkdir -p "$ETC/issue.d"
  {
    echo "AIO Pro WhatsApp relay - $(date -u '+%Y-%m-%d %H:%M UTC')"
    echo "$1"
    last_lines
    echo
  } > "$ETC/issue.d/wa-relay.issue"
}
tell() {
  [ "$(cat "$STATE/said" 2>/dev/null)" = "$1" ] && return 0
  curl -s -m 8 -o /dev/null "$FN?boot=$1" && echo "$1" > "$STATE/said"
  return 0
}
fail() {
  echo "wa-relay converge: stopped at $1" >&2
  show "setup stopped at: $1 (it tries again in a few minutes)"
  tell "stopped-$1"
  exit 1
}

changed=0

# 1. Nothing on this server listens for the outside world. The relay only
#    calls out, so every incoming port is shut, SSH included; the provider's
#    console stays as the way in.
command -v ufw >/dev/null 2>&1 || $APT install ufw >/dev/null 2>&1
if command -v ufw >/dev/null 2>&1 && ! ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw default deny incoming >/dev/null && ufw default allow outgoing >/dev/null \
    && ufw --force enable >/dev/null || echo "wa-relay converge: firewall not set" >&2
fi

# 2. Node 20 or newer (Ubuntu's own is older than the relay needs).
node_major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
if [ "$(node_major)" -lt 20 ]; then
  tell installing-node
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null || fail node-source
  $APT install nodejs >/dev/null || fail node-install
  [ "$(node_major)" -ge 20 ] || fail node-version
fi

# 3. The relay runs as its own user, which owns nothing but its state.
if ! id wabot >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$REPO" --no-create-home --shell /usr/sbin/nologin wabot || fail user
fi

# 4. Its packages, exactly as the lock file names them.
lock=$(sha256sum "$APP/package-lock.json" | cut -d' ' -f1) || fail lock-file
if [ ! -d "$APP/node_modules" ] || [ "$(cat "$STATE/lock" 2>/dev/null)" != "$lock" ]; then
  tell installing-packages
  (cd "$APP" && npm ci --omit=dev --no-audit --no-fund >/dev/null) || fail packages
  echo "$lock" > "$STATE/lock"
  changed=1
fi

# 5. Its settings. The app's public key is read out of the app itself, in a
#    box that can reach nothing, so nobody types it and nothing in that file
#    runs as root.
key=$(node -e '
  const vm = require("vm"), fs = require("fs"), w = {};
  try { vm.runInNewContext(fs.readFileSync(process.argv[1], "utf8"), { window: w }, { timeout: 2000 }); } catch (e) {}
  process.stdout.write(String((w.CONFIG && w.CONFIG.key) || ""));
' "$REPO/v2/config.js") || fail app-key
[ "${#key}" -ge 40 ] || fail app-key
settings=$(printf 'WA_FUNCTION_URL=%s\nSUPABASE_URL=%s\nSUPABASE_ANON_KEY=%s\nAUTH_DIR=/var/lib/wa-relay/auth\nKEY_FILE=/var/lib/wa-relay/relay.key\nLOG_LEVEL=info' "$FN" "$SB" "$key")
if [ "$settings" != "$(cat "$ETC/wa-relay.env" 2>/dev/null)" ]; then
  (umask 077 && printf '%s\n' "$settings" > "$ETC/wa-relay.env") || fail settings
  changed=1
fi

# 6. Its service.
if ! cmp -s "$APP/wa-relay.service" "$ETC/systemd/system/wa-relay.service"; then
  install -m 0644 "$APP/wa-relay.service" "$ETC/systemd/system/wa-relay.service" || fail service-file
  systemctl daemon-reload || fail service-reload
  changed=1
fi
systemctl enable wa-relay >/dev/null 2>&1 || fail service-enable

# 7. Start it, and start it again whenever its code has changed.
tree=$(git -C "$REPO" rev-parse HEAD:relay 2>/dev/null) || fail code-version
[ "$(cat "$STATE/tree" 2>/dev/null)" = "$tree" ] || changed=1
if [ "$changed" = 1 ] || ! systemctl is-active --quiet wa-relay; then
  systemctl restart wa-relay || fail service-start
  echo "$tree" > "$STATE/tree"
  sleep 4
fi

# 8. A browser, to print the customer's papers into files for the group.
#    It is looked for only after the relay is up, and nothing in this step
#    can stop the relay: without a browser the papers go out as addresses
#    instead of files. A try that did not work is not repeated for an hour.
BROWSERS=/opt/wa-relay-browsers
pw=$(node -p 'require(process.argv[1]).version' "$APP/node_modules/playwright-core/package.json" 2>/dev/null || echo "")
if [ -n "$pw" ] && [ "$(cat "$STATE/browser" 2>/dev/null)" != "$pw" ] \
   && [ -z "$(find "$STATE/browser-tried" -mmin -60 2>/dev/null)" ]; then
  touch "$STATE/browser-tried"
  tell installing-browser
  mkdir -p "$BROWSERS"
  (cd "$APP" && PLAYWRIGHT_BROWSERS_PATH="$BROWSERS" timeout 900 node node_modules/playwright-core/cli.js \
      install --with-deps --only-shell chromium >"$STATE/browser.log" 2>&1) \
    || (cd "$APP" && PLAYWRIGHT_BROWSERS_PATH="$BROWSERS" timeout 600 node node_modules/playwright-core/cli.js \
      install --only-shell chromium >>"$STATE/browser.log" 2>&1) || true
  chmod -R a+rX "$BROWSERS" 2>/dev/null || true
  if runuser -u wabot -- env PLAYWRIGHT_BROWSERS_PATH="$BROWSERS" HOME=/tmp \
       timeout 120 node "$APP/index.js" --print-test >>"$STATE/browser.log" 2>&1; then
    echo "$pw" > "$STATE/browser"
    tell "browser-ok-$pw"
  else
    tell "browser-cannot-print-$pw"
  fi
fi

if systemctl is-active --quiet wa-relay; then
  show "service: running   code: $(git -C "$REPO" rev-parse --short HEAD)"
  tell "running-$(git -C "$REPO" rev-parse --short HEAD:relay)"
else
  show "service: NOT running   code: $(git -C "$REPO" rev-parse --short HEAD)"
  tell "not-running-$(git -C "$REPO" rev-parse --short HEAD:relay)"
  exit 1
fi
