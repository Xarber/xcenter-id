#!/usr/bin/env bash
# Install as the appliance's restricted deployment identity command.
set -euo pipefail

fail() { printf 'Appliance preflight failed: %s\n' "$*" >&2; exit 1; }

# Only the fixed preflight verb and numeric candidate identity are accepted.
original_command="${SSH_ORIGINAL_COMMAND:-}"
[[ "$original_command" =~ ^preflight\ ([1-9][0-9]*)\ ([1-9][0-9]*)\ ([a-f0-9]{40})$ ]] ||
  fail 'Unsupported request'
run="${BASH_REMATCH[1]}"
attempt="${BASH_REMATCH[2]}"
candidate="${BASH_REMATCH[3]}"

state=/srv/xcenter/data/xcenter-id-public
snapshots=/srv/xcenter/data/xcenter-id-backups
for directory in "$state" "$snapshots"; do
  [[ -d "$directory" && ! -L "$directory" && "$(findmnt -n -o TARGET -T "$directory")" == /srv/xcenter/data ]] ||
    fail 'Production data mount is unavailable'
done
disk="$(df -Pk "$snapshots" | awk 'NR==2 {print $4}')"
[[ "$disk" =~ ^[0-9]+$ && "$disk" -ge 2097152 ]] || fail 'Backup requires at least 2 GiB free'
systemctl is-active --quiet xcenter-id-backup.timer || fail 'Scheduled backup timer is inactive'
[[ "$(systemctl show -p Result --value xcenter-id-backup.service)" == success ]] ||
  fail 'Most recent scheduled backup failed'

# The existing backup service publishes receipts only after SQLite quick_check.
newest="$(find "$snapshots" -mindepth 2 -maxdepth 2 -type f -name backup-receipt.txt -path '*/snapshot-*/*' \
  -printf '%T@ %p\n' | sort -rn | awk 'NR==1 {sub(/^[^ ]+ /,""); print}')"
[[ "$newest" =~ ^/srv/xcenter/data/xcenter-id-backups/snapshot-[0-9]{8}T[0-9]{6}Z/backup-receipt\.txt$ ]] ||
  fail 'No verified scheduled snapshot receipt'
grep -qx 'format=1' "$newest" && grep -qx 'quick_check=passed' "$newest" ||
  fail 'Invalid backup receipt'
date_utc="$(sed -n 's/^created_utc=//p' "$newest")"
[[ "$date_utc" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]] ||
  fail 'Invalid backup timestamp'
snapshot_time="$(date -u -d "$date_utc" +%s)"
age="$(( $(date -u +%s) - snapshot_time ))"
[[ "$age" -ge 0 && "$age" -le 172800 ]] || fail 'Most recent verified backup is older than 48 hours'

probe() {
  curl --noproxy '*' --resolve 'id.xcenter.it:443:127.0.0.1' --max-time 15 "$@" "https://id.xcenter.it/$route"
}
route=revision.txt
revision="$(probe -fsS)"
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || fail 'Unexpected live revision'
route=.well-known/openid-configuration
probe -fsS | jq -e '.issuer == "https://id.xcenter.it"' >/dev/null || fail 'Issuer discovery mismatch'
route=account/files
[[ "$(probe -sS -o /dev/null -w '%{http_code}')" == 401 ]] || fail 'Anonymous account file check did not return 401'

printf 'preflight=passed\nrun=%s\nattempt=%s\ncandidate=%s\nlive_revision=%s\nbackup_created_utc=%s\n' \
  "$run" "$attempt" "$candidate" "$revision" "$date_utc"
