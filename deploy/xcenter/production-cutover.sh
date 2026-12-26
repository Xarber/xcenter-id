#!/usr/bin/env bash
# Install as a fixed privileged appliance command. The release directory and
# port assignment are prepared by the appliance operator before approval.
set -euo pipefail
umask 077

fail() { printf 'Appliance cutover failed: %s\n' "$*" >&2; exit 1; }

command="${SSH_ORIGINAL_COMMAND:-${1:-}}"
[[ "$command" =~ ^deploy\ ([1-9][0-9]*)\ ([1-9][0-9]*)\ ([a-f0-9]{40})$ ]] ||
  fail 'Unsupported request'
run="${BASH_REMATCH[1]}"
attempt="${BASH_REMATCH[2]}"
revision="${BASH_REMATCH[3]}"

exec 9>/run/lock/xcenter-id-production.lock
flock -xn 9 || fail 'A release is already in progress'

home=/srv/xcenter/data/.xcenter-id-releases
plan="$home/$revision/approved-cutover"
[[ "$(findmnt -n -o TARGET -T "$home")" == /srv/xcenter/data ]] ||
  fail 'Production data mount is unavailable'
for trusted in "$home" "$home/$revision" "$plan"; do
  [[ ! -L "$trusted" && "$(stat -c '%u' "$trusted")" == 0 ]] ||
    fail 'The pre-staged release must be root-owned'
  mode="$(stat -c '%a' "$trusted")"
  (( (8#$mode & 8#022) == 0 )) || fail 'Unsafe release permissions'
done
[[ -f "$plan" && "$(stat -c '%s' "$plan")" -le 1024 ]] || fail 'Missing approved cutover plan'
mapfile -t fields < "$plan"
[[ "${#fields[@]}" == 4 && "${fields[0]}" == "run=$run" && "${fields[1]}" == "attempt=$attempt" &&
   "${fields[2]}" =~ ^previous=([a-f0-9]{40})$ ]] || fail 'Unexpected release identity'
previous="${BASH_REMATCH[1]}"
[[ "${fields[3]}" =~ ^port=(18[78][0-9]{2}|189[0-9]{2})$ ]] || fail 'Invalid loopback candidate port'
port="${BASH_REMATCH[1]}"

issuer=https://id.xcenter.it
probe() {
  local base="$1" path="$2"
  shift 2
  curl --noproxy '*' --silent --show-error --max-time 10 --max-filesize 32768 \
    --resolve 'id.xcenter.it:443:127.0.0.1' -H 'Host: id.xcenter.it' -H 'X-Forwarded-Proto: https' -H 'X-Forwarded-Host: id.xcenter.it' \
    "$@" "$base/$path"
}
dav_ready() {
  local base="$1" service="$2" collection="$3"
  [[ "$(probe "$base" ".well-known/$service" -X PROPFIND -o /dev/null -w '%{http_code}:%{redirect_url}')" == "308:$base/dav/$collection/" ]] &&
    [[ "$(probe "$base" "dav/$collection/" -X PROPFIND -o /dev/null -w '%{http_code}')" == 401 ]]
}
verify() {
  local base="$1" expected="$2"
  [[ "$(probe "$base" revision.txt --fail)" == "$expected" ]] &&
    probe "$base" .well-known/openid-configuration --fail |
      jq -e --arg issuer "$issuer" '.issuer == $issuer and (.code_challenge_methods_supported|index("S256")!=null)' >/dev/null &&
    [[ "$(probe "$base" account/files -o /dev/null -w '%{http_code}')" == 401 ]] &&
    dav_ready "$base" caldav calendar &&
    dav_ready "$base" carddav contacts
}
verify "$issuer" "$previous" || fail 'The live release changed after staging'
verify "http://127.0.0.1:$port" "$revision" || fail 'The staged loopback candidate failed smoke checks'

# Reuse the production backup service and its existing online SQLite manifest.
readiness="$(dirname -- "$(realpath -- "${BASH_SOURCE[0]}")")/production-readiness.sh"
systemctl start xcenter-id-backup.service || fail 'Pre-cutover backup failed'
backup="$(SSH_ORIGINAL_COMMAND="preflight $run $attempt $revision" "$readiness")" ||
  fail 'Appliance or backup verification failed'
grep -qx "live_revision=$previous" <<<"$backup" || fail 'The live release changed during backup'
backup_time="$(sed -n 's/^backup_created_utc=//p' <<<"$backup")"
[[ -n "$backup_time" && $(( $(date -u +%s) - $(date -u -d "$backup_time" +%s) )) -le 900 ]] ||
  fail 'A fresh verified backup is required'

site="$(realpath -e /etc/nginx/sites-enabled/id.xcenter.it.conf)"
[[ "$site" == /etc/nginx/sites-enabled/id.xcenter.it.conf ||
   "$site" == /etc/nginx/sites-available/id.xcenter.it.conf ]] || fail 'Unexpected issuer site path'
old_port="$(sed -nE 's@^[[:space:]]*proxy_pass http://127\.0\.0\.1:([0-9]+);[[:space:]]*$@\1@p' "$site" | sort -u)"
[[ "$old_port" =~ ^[0-9]{5}$ && "$old_port" != "$port" ]] ||
  fail 'Issuer has multiple upstreams or is already on the staged port'

record="$(mktemp -d "$home/$revision/cutover.XXXXXX")"
cp -p -- "$site" "$record/previous.conf"
printf '%s\n' "$backup" > "$record/backup-receipt.txt"
next="$(mktemp "$(dirname -- "$site")/.xcenter-id-cutover.XXXXXX")"
changed=false
finish() {
  local status=$?
  trap - EXIT
  if $changed; then
    printf 'cutover=rolled-back\n' > "$record/result"
    if ! cp -p -- "$record/previous.conf" "$next" || ! mv -f -- "$next" "$site" ||
      ! nginx -t || ! systemctl reload nginx || ! verify "$issuer" "$previous"; then
      printf 'cutover=rollback-verification-failed\n' > "$record/result"
      status=1
    fi
    if [[ "$status" == 0 ]]; then status=1; fi
  fi
  rm -f -- "$next"
  exit "$status"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cp -p -- "$site" "$next"
sed -E "s@(^[[:space:]]*proxy_pass http://127\\.0\\.0\\.1:)$old_port(;[[:space:]]*$)@\1$port\2@" "$site" > "$next"
! cmp -s -- "$site" "$next" || fail 'Issuer configuration did not change'
changed=true
mv -f -- "$next" "$site"
nginx -t
systemctl reload nginx

for ((tries=0; tries<5; tries++)); do
  if verify "$issuer" "$revision"; then
    printf 'cutover=passed\nrevision=%s\nprevious=%s\n' "$revision" "$previous" > "$record/result"
    changed=false
    cat "$record/result"
    exit 0
  fi
  sleep 2
done
fail 'Public verification failed'
