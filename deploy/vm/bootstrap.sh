#!/usr/bin/env bash
set -euo pipefail

if [[ $(id -u) -ne 0 ]]; then
  echo 'Run this script as root.' >&2
  exit 1
fi

source /etc/os-release
if [[ ${ID:-} != ubuntu ]]; then
  echo 'This bootstrap supports Ubuntu only.' >&2
  exit 1
fi

# Both application colors can remain running after a successful deployment.
if [[ ! -e /swapfile ]]; then
  fallocate -l 2G /swapfile.metro.tmp
  chmod 600 /swapfile.metro.tmp
  mkswap /swapfile.metro.tmp
  mv /swapfile.metro.tmp /swapfile
fi
if [[ $(stat -c %s /swapfile) -ne 2147483648 ]] || [[ $(blkid -o value -s TYPE /swapfile) != swap ]]; then
  echo '/swapfile must be a valid 2 GiB swap area; inspect it before rerunning bootstrap.' >&2
  exit 1
fi
chmod 600 /swapfile
if ! swapon --show=NAME --noheadings | grep -Fxq /swapfile; then
  swapon /swapfile
fi
if ! grep -Eq '^[[:space:]]*/swapfile[[:space:]]+' /etc/fstab; then
  printf '%s\n' '/swapfile none swap sw 0 0' >> /etc/fstab
fi
printf '%s\n' 'vm.swappiness=10' > /etc/sysctl.d/99-metro-swappiness.conf
sysctl -w vm.swappiness=10

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl ufw unattended-upgrades

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

if ! id metro >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash metro
fi
usermod -aG docker metro
timedatectl set-timezone Europe/Lisbon
systemctl enable --now docker unattended-upgrades

install -d -o metro -g metro -m 0750 /srv/metro /srv/metro/state /srv/metro/backups /srv/metro/edge
ufw allow 22/tcp
ufw allow 80/tcp
if [[ $(ufw status | head -n 1) != 'Status: active' ]]; then
  ufw --force enable
fi

install -d -m 0755 /etc/needrestart/conf.d
printf '%s\n' '$nrconf{override_rc}{qr(^actions\.runner\..+\.service$)} = 0;' > /etc/needrestart/conf.d/actions_runner_services.conf

docker compose version
id metro
ufw status
