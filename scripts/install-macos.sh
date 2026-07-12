#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This installer configures launchd and currently supports macOS only." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22.13 or newer is required." >&2
  exit 1
fi

node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 22 || (major === 22 && minor < 13)) process.exit(1)' || {
  echo "Node.js 22.13 or newer is required." >&2
  exit 1
}

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

npm ci
npm run test:all
npm run cli -- init
npm run cli -- daemon install

DOMAIN="gui/$(id -u)"
LABEL="io.research-skill-forge.daemon"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
launchctl bootout "$DOMAIN/$LABEL" >/dev/null 2>&1 || true
launchctl bootstrap "$DOMAIN" "$PLIST"

echo "Research Skill Forge is running at http://127.0.0.1:4777"
open "http://127.0.0.1:4777"
