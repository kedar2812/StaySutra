#!/usr/bin/env bash
# Sets a dashboard password, typed here and shown nowhere:
#   ssh -t staysutra /opt/staysutra/scripts/set-password.sh [email]
# Signs that account out on every device. Creates it, as an owner, if it is new.
set -euo pipefail
cd "$(dirname "$0")/.."
EMAIL="${1:-staysutrain@gmail.com}"

read -rsp "New password for $EMAIL: " PASSWORD; echo
[[ ${#PASSWORD} -ge 12 ]] || { echo "Use at least 12 characters. Nothing was changed."; exit 1; }
read -rsp "Once more: " AGAIN; echo
[[ "$PASSWORD" == "$AGAIN" ]] || { echo "The two do not match. Nothing was changed."; exit 1; }

export PASSWORD
docker compose run --rm -T -e PASSWORD seed npx tsx scripts/create-user.ts "$EMAIL" StaySutra OWNER < /dev/null
echo "Sign in at https://admin.staysutra.in"
