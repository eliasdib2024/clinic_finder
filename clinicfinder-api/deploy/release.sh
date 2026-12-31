#!/bin/bash
# release.sh – installs a new version of the API and switches to it.
#     sudo /opt/clinicfinder/deploy/release.sh s3://clinicfinder-deploy-XXXX/clinicfinder-api.zip
# 1. downloads the zip (from the private deploy bucket) into a new folder under /opt/clinicfinder/releases
# 2. npm ci (also runs prisma generate), 3. applies new database migrations, 4. switches "current" to it,
# 5. restarts the service and checks /health. If anything fails, the running version is left untouched.
# To go back: sudo ln -sfn /opt/clinicfinder/releases/<older> /opt/clinicfinder/current && sudo systemctl restart clinicfinder-api
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
SRC="${1:?Give the S3 path of clinicfinder-api.zip, e.g. s3://clinicfinder-deploy-1234/clinicfinder-api.zip}"
STAMP=$(date +%Y%m%d-%H%M%S)
DIR=/opt/clinicfinder/releases/$STAMP
CA=/opt/clinicfinder/rds-global-bundle.pem

echo "== Download $SRC"
TMPZIP=$(mktemp --suffix .zip)
aws s3 cp --only-show-errors "$SRC" "$TMPZIP"
install -d -o clinicfinder -g clinicfinder "$DIR"
unzip -q "$TMPZIP" -d "$DIR" && rm -f "$TMPZIP"
# the zip may contain a top folder (clinicfinder-api/…): use the folder that has package.json
ROOT=$(dirname "$(find "$DIR" -maxdepth 3 -name package.json -not -path '*/node_modules/*' | head -1)")
if [ "$ROOT" != "$DIR" ]; then shopt -s dotglob; mv "$ROOT"/* "$DIR"/; rmdir "$ROOT" 2>/dev/null || true; fi
rm -rf "$DIR/node_modules" "$DIR/.env" "$DIR/src/generated"   # never use files from a developer's machine
find "$DIR/deploy" -type f -exec sed -i 's/\r$//' {} + 2>/dev/null || true
chown -R clinicfinder:clinicfinder "$DIR"

/opt/clinicfinder/deploy/load-secrets.sh
as_app() { systemd-run --quiet --wait --pipe --collect --uid=clinicfinder --gid=clinicfinder \
  -p WorkingDirectory="$DIR" -p EnvironmentFile=/run/clinicfinder/api.env \
  -E NODE_ENV=production -E NODE_EXTRA_CA_CERTS=$CA -E HOME=/opt/clinicfinder -E PATH=/usr/local/bin:/usr/bin:/bin "$@"; }

echo "== npm ci (dependencies + prisma generate)"
as_app npm ci --no-audit --no-fund --include=dev

echo "== Database migrations"
# The Prisma CLI has its own SSL options: verify RDS's certificate with sslcert + sslaccept=strict
DB_URL=$(sed -n 's/^DATABASE_URL="\(.*\)"$/\1/p' /run/clinicfinder/api.env)
MIGRATE_URL="${DB_URL%%\?*}?sslmode=require&sslcert=/opt/clinicfinder/rds-root-ca.pem&sslaccept=strict"
as_app env MIGRATE_DATABASE_URL="$MIGRATE_URL" npx prisma migrate deploy

echo "== Switch to $STAMP and restart"
ln -sfn "$DIR" /opt/clinicfinder/current
systemctl restart clinicfinder-api
for i in $(seq 1 30); do
  if curl -sf http://127.0.0.1:3000/health >/dev/null; then
    echo "API is up: $(curl -s http://127.0.0.1:3000/health)"
    # keep the 3 newest releases
    ls -1dt /opt/clinicfinder/releases/*/ | tail -n +4 | xargs -r rm -rf
    exit 0
  fi
  sleep 2
done
echo "The API did not answer /health. Logs:  sudo journalctl -u clinicfinder-api -n 100 --no-pager" >&2
exit 1
