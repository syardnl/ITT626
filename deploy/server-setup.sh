#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu server (e.g. an Azure VM): installs Docker and adds
# swap, so a small 1 GB machine can build the React app. Run as the normal login user.
set -euo pipefail

if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

if ! swapon --show | grep -q /swapfile; then
  echo "Adding 2 GB of swap..."
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo
echo "Done. Log out and log in again (so Docker works without sudo), then run: ./deploy/deploy.sh"
