#!/bin/sh
# Optional: lets this copy of the app read its owner's own Garmin data. Runs before nginx starts and writes
# /tmp/garmin.conf, which the server block includes. Without GARMIN_CODE it writes nothing and there is no link.
#
#   GARMIN_CODE      what each phone types in to use the link: 16 or more characters, any kind
#   INFLUX_URL       the InfluxDB 1.x that garmin-grafana fills, as this container reaches it, like http://192.168.1.10:8086
#   INFLUX_USER      only if that InfluxDB asks for a sign-in
#   INFLUX_PASSWORD
#
# It only reads. InfluxDB 1.x would still carry out a DROP sent as a GET, so the phone never sends a query: it names a
# database and a day, and the one question asked is written here. Garmin's Personal API is read-only.
set -eu
out=${GARMIN_CONF:-/tmp/garmin.conf}
rm -f "$out"
[ -n "${GARMIN_CODE:-}" ] || exit 0
# refused, and the app is told why, so nobody has to guess from the phone
say() {
  echo "garmin.sh: $1. The Garmin link stays off." >&2
  echo "location /garmin/ { default_type application/json; add_header Cache-Control no-store always; add_header X-Link code always; return 409 '{\"why\":\"$2\"}'; }" > "$out"
  exit 0
}
# spaces around it are a slip. Symbols go as hex, as src/core/code.ts sends them, so none can mean anything to nginx
code=${GARMIN_CODE#"${GARMIN_CODE%%[![:space:]]*}"}; code=${code%"${code##*[![:space:]]}"}
[ "${#code}" -ge 16 ] || say 'GARMIN_CODE needs at least 16 characters' short
case "$code" in *[!A-Za-z0-9_-]*) code="x-$(printf %s "$code" | od -An -v -tx1 | tr -d ' \n')" ;; esac
influx=${INFLUX_URL:-}; influx=${influx%/}
case "$influx" in
  '') ;;
  http://*|https://*) case "${influx#*://}" in ''|*[!A-Za-z0-9.:_-]*) say 'INFLUX_URL should look like http://192.168.1.10:8086' influx ;; esac ;;
  *) say 'INFLUX_URL should start with http:// or https://' influx ;;
esac
has=false; [ -z "$influx" ] || has=true
auth=
[ -z "${INFLUX_USER:-}" ] || auth="Basic $(printf '%s:%s' "$INFLUX_USER" "${INFLUX_PASSWORD:-}" | base64 | tr -d '\n')"
dns=$(awk '$1 == "nameserver" { print ($2 ~ /:/ ? "[" $2 "]" : $2); exit }' /etc/resolv.conf)
own="error_page 403 = @garmin_code;"
guard="$own
    if (\$http_x_code != \"$code\") { return 403; }
    # only what is named here goes on. Garmin's gateway turns away a request that carries a proxy's X-Forwarded headers
    proxy_pass_request_headers off; proxy_set_header User-Agent \"glpathlete\"; proxy_set_header Accept \"*/*\";
    proxy_http_version 1.1; proxy_set_header Connection \"\"; proxy_pass_request_body off;
    proxy_buffer_size 32k; proxy_buffers 8 32k; proxy_busy_buffers_size 64k; proxy_hide_header Set-Cookie; proxy_hide_header Content-Security-Policy;
    proxy_connect_timeout 8s; proxy_read_timeout 25s;"
tls="proxy_ssl_server_name on; proxy_ssl_verify on; proxy_ssl_verify_depth 3; proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;"
garmin=https://personal.connectapi.garmin.com
umask 077
{
cat <<CONF
resolver ${dns:-127.0.0.11} valid=60s;
location @garmin_code { internal; add_header X-Link code always; add_header Cache-Control no-store always; return 403; }
location = /garmin/ {
    $own
    if (\$http_x_code != "$code") { return 403; }
    default_type application/json;
    add_header Cache-Control no-store always;
    return 200 '{"influx":$has,"api":true}';
}
location = /garmin/token {
    $guard $tls
    proxy_set_header Authorization \$http_authorization; proxy_set_header Content-Length 0;
    if (\$request_method != POST) { return 405; }
    set \$garmin $garmin;
    proxy_pass \$garmin/personalapitoken-service/personal-api/personal-api-key/token;
}
location ~ "^/garmin/api/(?<gpath>(usersummary|sleep|hrv|weight)-service/[A-Za-z0-9/-]+)\$" {
    $guard $tls
    proxy_set_header Authorization \$http_authorization; proxy_set_header Content-Length "";
    if (\$request_method != GET) { return 405; }
    set \$garmin $garmin;
    proxy_pass \$garmin/\$gpath\$is_args\$args;
}
CONF
[ -z "$influx" ] || cat <<CONF
location ~ "^/garmin/influx/(?<gdb>[A-Za-z0-9_.-]+)/(?<gday>\d\d\d\d-\d\d-\d\d)\$" {
    $guard
    proxy_ssl_server_name on;
    proxy_set_header Authorization "$auth"; proxy_set_header Content-Length "";
    if (\$request_method != GET) { return 405; }
    set \$influx $influx;
    # SELECT "restingHeartRate" FROM "DailyStats" WHERE time >= 'DAYT00:00:00Z'; SELECT "sleepTimeSeconds","avgOvernightHrv" FROM "SleepSummary" WHERE time >= 'DAYT00:00:00Z'; SELECT "weight" FROM "BodyComposition" WHERE time >= 'DAYT00:00:00Z'
    proxy_pass "\$influx/query?db=\$gdb&q=SELECT%20%22restingHeartRate%22%20FROM%20%22DailyStats%22%20WHERE%20time%20%3E%3D%20%27\${gday}T00%3A00%3A00Z%27%3B%20SELECT%20%22sleepTimeSeconds%22%2C%22avgOvernightHrv%22%20FROM%20%22SleepSummary%22%20WHERE%20time%20%3E%3D%20%27\${gday}T00%3A00%3A00Z%27%3B%20SELECT%20%22weight%22%20FROM%20%22BodyComposition%22%20WHERE%20time%20%3E%3D%20%27\${gday}T00%3A00%3A00Z%27";
}
CONF
} > "$out"
echo "garmin.sh: the Garmin link is on$([ "$has" = true ] && echo ', with InfluxDB')."
