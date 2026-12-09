#!/bin/sh
# Fetches the newest relay image from GitHub and restarts only if it changed.
# Run nightly by cron (deploy/ANLEITUNG.md): running sessions restart, agents reconnect by themselves.
cd "$(dirname "$0")/.." || exit 1
docker compose pull relay && docker compose up -d && docker image prune -f
