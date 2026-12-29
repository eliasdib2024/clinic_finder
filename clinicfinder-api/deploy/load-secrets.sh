#!/bin/bash
# load-secrets.sh – reads every parameter under /clinicfinder/prod/ from AWS SSM Parameter Store (SecureString,
# decrypted with KMS) and writes them as KEY=value lines to /run/clinicfinder/api.env.
#   • /run is in memory: the file disappears on reboot and is written again at each start.
#   • Only root can read it (0600); systemd reads it before starting the API as the "clinicfinder" user.
#   • The server's IAM role gives the permission: no AWS keys are stored on the server.
set -euo pipefail
PREFIX="${SECRETS_PREFIX:-/clinicfinder/prod/}"
TOKEN=$(curl -sf -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')
REGION=$(curl -sf -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/placement/region)
install -d -m 0700 /run/clinicfinder
TMP=$(mktemp /run/clinicfinder/.api.env.XXXXXX)
chmod 0600 "$TMP"
aws ssm get-parameters-by-path --region "$REGION" --path "$PREFIX" --recursive --with-decryption \
  --query 'Parameters[*].{Name:Name,Value:Value}' --output json \
  | python3 /opt/clinicfinder/deploy/secrets-to-env.py "$PREFIX" > "$TMP"
if [ ! -s "$TMP" ]; then echo "No parameters found under $PREFIX in $REGION" >&2; rm -f "$TMP"; exit 1; fi
mv -f "$TMP" /run/clinicfinder/api.env
echo "Loaded $(wc -l < /run/clinicfinder/api.env) settings from $PREFIX"
