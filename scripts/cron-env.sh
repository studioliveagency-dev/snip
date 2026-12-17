#!/usr/bin/env bash
set -u
ENVFILE="$HOME/.config/snip/env"
[ -f "$ENVFILE" ] || { echo "cron-env: env file absent" >&2; exit 78; }
set -a; . "$ENVFILE"; set +a
rc=0
for n in SNIP_GMAIL_USER SNIP_GMAIL_APP_PASSWORD SNIP_ADMIN_TOKEN; do
  eval "v=\${$n:-}"; [ ${#v} -eq 0 ] && { echo "cron-env: $n vide" >&2; rc=78; }
done
[ $rc -ne 0 ] && exit $rc
exec "$@"
