#!/bin/sh
# Optional, for a copy you host for your own household: lets the devices of one person keep the same log through it. Runs before nginx starts and
# writes /tmp/sync.conf, which the server block includes. Without SYNC_CODE it writes nothing and nothing can be stored.
#
#   SYNC_CODE   what a device has to know before this server stores anything: 16 or more letters, digits, - or _
#               One household, one code. Each person's devices still share a log only with each other.
#   SYNC_DIR    a folder that outlives the container and that nginx can write to; /data unless you say otherwise
#
# The server only ever holds sealed files. Each device writes files of its own, named by itself and a rising number, and
# reads the others', so no two devices write to one file and nothing here has to understand what is in them.
set -eu
out=${SYNC_CONF:-/tmp/sync.conf}
rm -f "$out"
[ -n "${SYNC_CODE:-}" ] || exit 0
say() { echo "sync.sh: $1. Sync stays off." >&2; exit 0; }
case "$SYNC_CODE" in *[!A-Za-z0-9_-]*) say 'SYNC_CODE may only hold letters, digits, - and _' ;; esac
[ "${#SYNC_CODE}" -ge 16 ] || say 'SYNC_CODE needs at least 16 characters'
dir=${SYNC_DIR:-/data}
case "$dir" in /*) ;; *) say 'SYNC_DIR should be a full path' ;; esac
case "$dir" in *[!A-Za-z0-9/._-]*) say 'SYNC_DIR may only hold letters, digits, /, ., - and _' ;; esac
{ mkdir -p "$dir/sync" && touch "$dir/sync/.try" && rm "$dir/sync/.try"; } 2>/dev/null || say "nginx (uid $(id -u)) cannot write to $dir"
umask 077
cat > "$out" <<CONF
location = /sync/ {
    default_type application/json;
    add_header Cache-Control no-store always;
    add_header X-Link sync always;
    if (\$http_x_code != "$SYNC_CODE") { return 403; }
    return 200 '{"sync":true}';
}
# a room is 256 bits that only its devices can work out, and there is no list of rooms
location ~ "^/sync/[0-9a-f]{64}/\$" {
    if (\$http_x_code != "$SYNC_CODE") { return 403; }
    if (\$request_method != GET) { return 405; }
    root $dir;
    access_log off;
    log_not_found off;
    add_header Cache-Control no-store always;
    add_header X-Link sync always;
    autoindex on;
    autoindex_format json;
}
location ~ "^/sync/[0-9a-f]{64}/(stop|[0-9a-f]{16}\.[0-9]{1,12})\$" {
    if (\$http_x_code != "$SYNC_CODE") { return 403; }
    if (\$request_method !~ ^(GET|PUT|DELETE)\$) { return 405; }
    root $dir;
    access_log off;
    log_not_found off;
    add_header Cache-Control no-store always;
    add_header X-Link sync always;
    default_type application/octet-stream;
    dav_methods PUT DELETE;
    create_full_put_path on;
    dav_access user:rw;
    client_max_body_size 8m;
}
CONF
echo "sync.sh: sync is on."
