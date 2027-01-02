#!/bin/bash
# Puts the tablebase page on the internet, on this computer (Ubuntu), or updates it:
#
#     sudo public/install.sh example.org www.example.org
#
# One or several names, which must already lead to this computer. Caddy gets the HTTPS certificate by itself.
# To take the site down: sudo systemctl disable --now caddy rmobtables
set -euo pipefail

HERE=$(cd "$(dirname "$0")/.." && pwd)
LIBRARY=${LIBRARY:-$HERE/../rmobProbe/librmobprobe.so}
PUBLIC=${PUBLIC:-/mnt/ssd-1/public} # made by publish.sh
SITE=/opt/rmobtables
MARK="# Made by rmobView/public/install.sh"

[[ $# -gt 0 ]] || { echo "Usage: sudo $0 DOMAIN [DOMAIN...]"; exit 1; }
for name in "$@"; do
	[[ $name =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ && $name == *.* ]] || { echo "$name is not a domain name"; exit 1; }
done
DOMAINS=$(printf ', %s' "$@")
DOMAINS=${DOMAINS:2}
[[ $EUID == 0 ]] || { echo "Run it with sudo"; exit 1; }
[[ -f $LIBRARY ]] || { echo "$LIBRARY not found: run make in rmobProbe"; exit 1; }
[[ -f $PUBLIC/SHA256SUMS ]] || { echo "No tables in $PUBLIC: run public/publish.sh first, without sudo"; exit 1; }

command -v caddy > /dev/null || { apt-get update && apt-get install -y caddy; }
if [[ -f /etc/caddy/Caddyfile ]] && ! grep -qF "$MARK" /etc/caddy/Caddyfile; then
	cp -n /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-rmobtables
fi

install -d -m 755 $SITE
install -m 644 "$HERE"/{server.py,tables.py,home.html,tables.html,tables.js,learn.html,making.html,endgames.html,puzzles.html,scoring.html,scoring.js,scoring.json,learn.css,learn.js,learn.json,pieces.svg,stats.json} $SITE/
install -m 755 "$LIBRARY" $SITE/librmobprobe.so
ln -sfn "$PUBLIC" $SITE/download
install -m 644 "$HERE/LICENSE" "$PUBLIC/LICENSE.txt"
install -m 644 "$HERE/public/downloads.txt" "$PUBLIC/README.txt"

install -m 644 "$HERE/public/rmobtables.service" /etc/systemd/system/rmobtables.service
{ echo "$MARK"; sed "s/^DOMAIN /$DOMAINS /" "$HERE/public/Caddyfile"; } > /etc/caddy/Caddyfile

systemctl daemon-reload
systemctl enable rmobtables caddy
systemctl restart rmobtables caddy
if command -v ufw > /dev/null; then
	ufw allow 80/tcp
	ufw allow 443/tcp
fi
echo "Open https://$1 (the first certificate can take a minute)"
