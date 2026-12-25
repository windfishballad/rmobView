#!/bin/bash
# Puts the tablebase page on the internet, on this computer (Ubuntu), or updates it:
#
#     sudo public/install.sh tables.example.org
#
# The name must already lead to this computer. Caddy gets the HTTPS certificate by itself.
# To take the site down: sudo systemctl disable --now caddy rmobtables
set -euo pipefail

DOMAIN=${1:-}
HERE=$(cd "$(dirname "$0")/.." && pwd)
LIBRARY=${LIBRARY:-$HERE/../rmobProbe/librmobprobe.so}
PUBLIC=${PUBLIC:-/mnt/ssd-1/public} # made by publish.sh
SITE=/opt/rmobtables
MARK="# Made by rmobView/public/install.sh"

[[ $DOMAIN =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ && $DOMAIN == *.* ]] || { echo "Usage: sudo $0 DOMAIN"; exit 1; }
[[ $EUID == 0 ]] || { echo "Run it with sudo"; exit 1; }
[[ -f $LIBRARY ]] || { echo "$LIBRARY not found: run make in rmobProbe"; exit 1; }
[[ -f $PUBLIC/SHA256SUMS ]] || { echo "No tables in $PUBLIC: run public/publish.sh first, without sudo"; exit 1; }

command -v caddy > /dev/null || { apt-get update && apt-get install -y caddy; }
if [[ -f /etc/caddy/Caddyfile ]] && ! grep -qF "$MARK" /etc/caddy/Caddyfile; then
	cp -n /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-rmobtables
fi

install -d -m 755 $SITE
install -m 644 "$HERE"/{server.py,tables.py,tables.html,tables.js,pieces.svg,stats.json} $SITE/
install -m 755 "$LIBRARY" $SITE/librmobprobe.so
ln -sfn "$PUBLIC" $SITE/download

install -m 644 "$HERE/public/rmobtables.service" /etc/systemd/system/rmobtables.service
{ echo "$MARK"; sed "s/^DOMAIN /$DOMAIN /" "$HERE/public/Caddyfile"; } > /etc/caddy/Caddyfile

systemctl daemon-reload
systemctl enable rmobtables caddy
systemctl restart rmobtables caddy
if command -v ufw > /dev/null; then
	ufw allow 80/tcp
	ufw allow 443/tcp
fi
echo "Open https://$DOMAIN (the first certificate can take a minute)"
