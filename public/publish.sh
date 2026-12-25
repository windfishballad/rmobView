#!/bin/bash
# Copies finished tables to the folder of the public site, and makes their checksums:
#
#     public/publish.sh
#
# Not while rmobTB is running, as some tables would be incomplete. Restart the site afterwards if it is
# installed, so that the page opens the new tables: sudo systemctl restart rmobtables
set -euo pipefail

RMOB=${RMOB:-/mnt/ssd-0/rMob} DTO=${DTO:-/mnt/ssd-1/dto} XTRA=${XTRA:-/mnt/ssd-1/xtra}
PUBLIC=${PUBLIC:-/mnt/ssd-1/public}

if pgrep -x rmobTB > /dev/null; then
	echo "rmobTB is running: publish when it has finished"
	exit 1
fi

mkdir -p "$PUBLIC"/{rmob,dto,xtra}
rsync -a --chmod=F644 --include='*.rmob' --exclude='*' "$RMOB"/ "$PUBLIC"/rmob/ &
rsync -a --chmod=F644 --include='*.dto' --exclude='*' "$DTO"/ "$PUBLIC"/dto/ &
rsync -a --chmod=F644 --include='*.xtra' --exclude='*' "$XTRA"/ "$PUBLIC"/xtra/ &
for job in $(jobs -p); do wait "$job"; done

cd "$PUBLIC"
find rmob dto xtra -type f ! -name '.*' -print0 | xargs -0 -P 16 -n 4 sha256sum | sort -k2 > SHA256SUMS.new
mv SHA256SUMS.new SHA256SUMS
echo "$(wc -l < SHA256SUMS) files, $(du -sh . | cut -f1) in $PUBLIC"
