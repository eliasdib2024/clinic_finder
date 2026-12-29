#!/bin/bash
# run.sh – runs a one-off command (seed, OSM import, mail test…) with the production settings, as the
# clinicfinder user, in the current release – exactly like the API service sees them.
#   Example:  sudo /opt/clinicfinder/deploy/run.sh npm run db:seed
set -euo pipefail
/opt/clinicfinder/deploy/load-secrets.sh >/dev/null
exec systemd-run --quiet --wait --pty --collect --uid=clinicfinder --gid=clinicfinder \
  -p WorkingDirectory=/opt/clinicfinder/current -p EnvironmentFile=/run/clinicfinder/api.env \
  -E NODE_ENV=production -E NODE_EXTRA_CA_CERTS=/opt/clinicfinder/rds-global-bundle.pem \
  -E HOME=/opt/clinicfinder -E PATH=/usr/local/bin:/usr/bin:/bin "$@"
