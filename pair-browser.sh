#!/usr/bin/env bash
set -euo pipefail

dev_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
case "${1:-}" in
  dev)
    state_dir="$HOME/.local/state/orca-browser-dev"
    export XDG_CONFIG_HOME="$state_dir/config"
    bundle="$dev_dir/out"
    port=16789
    ;;
  preview)
    printf 'The Dev preview at /preview/web-index.html on port 16789 opens without pairing.\n'
    exit 0
    ;;
  build)
    state_dir="$HOME/.local/state/orca-browser"
    build_dir=$(cd -- "$dev_dir/../orca-build" && pwd)
    bundle="$build_dir/$(jq -er '.artifact' "$build_dir/RELEASE.json")"
    port=16787
    ;;
  *)
    printf 'Usage: bash pair-browser.sh dev|build\n' >&2
    exit 2
    ;;
esac

host=$(tailscale status --json | jq -er '.Self.DNSName | rtrimstr(".")')
runtime_hash=$(<"$bundle/orcad/.runtime-node")
runtime="$bundle/runtimes/node-$runtime_hash/bin/node"
export ORCA_USER_DATA_PATH="$state_dir/profile"
exec "$runtime" "$bundle/orcad/out/cli/index.js" pair \
  --environment local --address "https://$host:$port"
