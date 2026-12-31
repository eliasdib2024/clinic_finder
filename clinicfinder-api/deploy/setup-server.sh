#!/bin/bash
# setup-server.sh – prepares a NEW Amazon Linux 2023 EC2 instance for the ClinicFinder API. Run it ONCE, as root:
#     sudo bash setup-server.sh
# It installs Node.js 22, adds 2 GB of swap (a micro instance has 1 GB of memory), creates the "clinicfinder"
# user and folders, downloads Amazon's certificate bundle for RDS, and installs the systemd service.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "== System updates and tools"
dnf -y upgrade --refresh
dnf -y install unzip tar xz python3 cronie
systemctl enable --now crond

echo "== Swap file (2 GB) so npm install fits in memory"
if ! swapon --show | grep -q /swapfile; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== Node.js 22 (official build from nodejs.org)"
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) echo "Unsupported CPU $(uname -m)"; exit 1 ;; esac
NODE_FILE=$(curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | awk -v a="linux-$ARCH.tar.xz" '$2 ~ a"$" {print $2}')
curl -fsSL -o "/tmp/$NODE_FILE" "https://nodejs.org/dist/latest-v22.x/$NODE_FILE"
(cd /tmp && curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | grep " $NODE_FILE\$" | sha256sum -c -)
tar -xJf "/tmp/$NODE_FILE" -C /usr/local --strip-components=1 --exclude CHANGELOG.md --exclude LICENSE --exclude README.md
rm -f "/tmp/$NODE_FILE"
node -v

echo "== User and folders"
id clinicfinder &>/dev/null || useradd --system --create-home --home-dir /opt/clinicfinder --shell /sbin/nologin clinicfinder
install -d -o clinicfinder -g clinicfinder -m 0750 /opt/clinicfinder /opt/clinicfinder/releases
install -d -o root -g root -m 0755 /opt/clinicfinder/deploy
install -m 0755 "$HERE"/load-secrets.sh "$HERE"/run.sh "$HERE"/release.sh /opt/clinicfinder/deploy/
install -m 0644 "$HERE"/secrets-to-env.py /opt/clinicfinder/deploy/
sed -i 's/\r$//' /opt/clinicfinder/deploy/*   # Windows line endings, if an editor added them

echo "== Amazon RDS certificate bundle (to verify the database's certificate)"
curl -fsSL -o /opt/clinicfinder/rds-global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
chmod 0644 /opt/clinicfinder/rds-global-bundle.pem
# Prisma's migration tool reads only the FIRST certificate of a file: give it just the Frankfurt root CA
( cd /tmp && rm -f rdsca-* && csplit -s -z -f rdsca- /opt/clinicfinder/rds-global-bundle.pem '/-----BEGIN CERTIFICATE-----/' '{*}' \
  && for f in /tmp/rdsca-*; do openssl x509 -in "$f" -noout -subject | grep -q "eu-central-1 Root CA RSA2048 G1" && cp "$f" /opt/clinicfinder/rds-root-ca.pem; done; rm -f /tmp/rdsca-* )
chmod 0644 /opt/clinicfinder/rds-root-ca.pem

echo "== systemd service"
install -m 0644 "$HERE"/clinicfinder-api.service /etc/systemd/system/clinicfinder-api.service
systemctl daemon-reload
systemctl enable clinicfinder-api

echo "== Automatic security updates every night at 03:30"
echo '30 3 * * * root dnf -y upgrade --security >/var/log/dnf-security.log 2>&1' > /etc/cron.d/security-updates

echo
echo "Server ready. Next: create the SSM parameters, then run:"
echo "  sudo /opt/clinicfinder/deploy/release.sh <S3 path of clinicfinder-api.zip>"
