#!/usr/bin/env bash
set -euo pipefail

dev_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
build_dir=$(cd -- "$dev_dir/../orca-build" && pwd)
releases="$build_dir/out/releases"
manifest="$build_dir/RELEASE.json"
state_dir="$HOME/.local/state/orca-browser"
unit=orca-build-browser.service

usage() {
  printf 'Usage: bash release-browser.sh stage [git-ref]\n'
  printf '       bash release-browser.sh publish <staged-commit>\n'
}

bundle_node() {
  local release_dir="$1" runtime_hash
  runtime_hash=$(<"$release_dir/orcad/.runtime-node")
  [[ "$runtime_hash" =~ ^[0-9a-f]{64}$ ]] || return 1
  printf '%s/runtimes/node-%s/bin/node\n' "$release_dir" "$runtime_hash"
}

stage_release() {
  local commit="$1" staging candidate
  candidate="$releases/$commit"
  if [[ -f "$candidate/RELEASE.json" ]]; then
    printf 'Already staged %s\n' "$candidate"
    return
  fi

  staging=$(mktemp -d "$releases/.stage.XXXXXXXX")
  trap 'git -C "$dev_dir" worktree remove --force "$staging/source" 2>/dev/null || true
        rmdir "$staging/bundle" 2>/dev/null || true
        rmdir "$staging" 2>/dev/null || true' EXIT
  git -C "$dev_dir" worktree add --detach "$staging/source" "$commit"
  (
    cd -- "$staging/source"
    export PATH="$HOME/.local/share/orca-browser/bin:$PATH"
    export ORCA_BACKGROUND_LAUNCH=1
    export ORCA_NODE_RUNTIME_CACHE_DIR="$build_dir/out/node-runtime-cache"
    pnpm install --frozen-lockfile --ignore-scripts --reporter=append-only
    pnpm --dir mobile install --frozen-lockfile --reporter=append-only
    pnpm run build:web
    node config/scripts/build/mobile-web-app/build-mobile-web-app-bundle.mjs
    pnpm run build:orcad
  )

  mkdir -- "$staging/bundle"
  mv -- "$staging/source/out/"{web,orcad,runtimes} "$staging/bundle/"
  jq -n --arg commit "$commit" --arg builtAt "$(date -u +%FT%TZ)" \
    '{source:"orca-dev", commit:$commit, builtAt:$builtAt, artifact:("out/releases/" + $commit)}' \
    > "$staging/bundle/RELEASE.json"
  git -C "$dev_dir" worktree remove --force "$staging/source"
  mv -T -- "$staging/bundle" "$candidate"
  rmdir -- "$staging"
  trap - EXIT
  printf 'Staged %s\nPublish with: bash release-browser.sh publish %s\n' "$candidate" "$commit"
}

start_release() {
  local release_dir="$1" runtime="$2" pairing_address="$3" attempt
  systemd-run --user --unit="$unit" --description='Orca headless browser runtime' \
    --working-directory="$build_dir" --setenv="PATH=$PATH" --setenv=ORCA_BACKGROUND_LAUNCH=1 \
    --setenv=ORCA_TELEMETRY_DISABLED=1 --setenv="ORCA_USER_DATA=$state_dir/profile" \
    --property="StandardOutput=append:$state_dir/serve.jsonl" \
    --property="StandardError=append:$state_dir/serve.stderr.log" \
    "$runtime" "$release_dir/orcad/orcad-server.js" --bind 127.0.0.1 --port 6787 \
    --refuse-public --no-pairing --pairing-address "$pairing_address" \
    --web-client-root "$release_dir/web" --json || return 1

  for ((attempt=0; attempt<30; attempt++)); do
    systemctl --user is-active --quiet "$unit" || return 1
    if curl -fsS --max-time 2 -o /dev/null http://127.0.0.1:6787/web-index.html &&
       ORCA_USER_DATA_PATH="$state_dir/profile" "$runtime" "$release_dir/orcad/out/cli/index.js" \
         status --environment local --json | jq -e '.ok == true' >/dev/null; then
      return 0
    fi
    sleep 1
  done
  return 1
}

publish_release() {
  local commit="$1" candidate previous_artifact previous_dir previous_node new_node host pending_manifest
  candidate="$releases/$commit"
  if [[ "$(jq -er '.commit' "$manifest")" == "$commit" ]]; then
    printf 'Production already runs %s\n' "$commit"
    return
  fi
  jq -e --arg commit "$commit" '.commit == $commit' "$candidate/RELEASE.json" >/dev/null
  previous_artifact=$(jq -er '.artifact' "$manifest")
  [[ "$previous_artifact" == out || "$previous_artifact" =~ ^out/releases/[0-9a-f]{40}$ ]]
  previous_dir="$build_dir/$previous_artifact"
  previous_node=$(bundle_node "$previous_dir")
  new_node=$(bundle_node "$candidate")
  [[ -x "$previous_node" && -x "$new_node" && -s "$candidate/web/web-index.html" ]]
  "$new_node" "$candidate/orcad/orcad-server.js" --version
  host=$(tailscale status --json | jq -er '.Self.DNSName | rtrimstr(".")')
  pending_manifest=$(mktemp "$build_dir/.RELEASE.json.XXXXXXXX")
  cp -- "$candidate/RELEASE.json" "$pending_manifest"

  systemctl --user stop "$unit"
  if start_release "$candidate" "$new_node" "https://$host:16787" &&
     mv -T -- "$pending_manifest" "$manifest"; then
    printf 'Published %s\n' "$commit"
    return
  fi

  printf 'Release failed. Restarting the previous build.\n' >&2
  systemctl --user stop "$unit" || true
  unlink "$pending_manifest" || true
  start_release "$previous_dir" "$previous_node" "https://$host:16787" ||
    printf 'The previous build also failed to start. See %s/serve.stderr.log.\n' "$state_dir" >&2
  return 1
}

if [[ $# -eq 0 || "${1:-}" == --help ]]; then
  usage
  exit 0
fi

umask 077
mkdir -p -- "$releases"
exec 9>"$releases/.lock"
flock 9

case "$1" in
  stage)
    [[ $# -le 2 ]] || { usage >&2; exit 2; }
    commit=$(git -C "$dev_dir" rev-parse --verify --end-of-options "${2:-HEAD}^{commit}")
    stage_release "$commit"
    ;;
  publish)
    [[ $# -eq 2 && "$2" =~ ^[0-9a-f]{40}$ ]] || { usage >&2; exit 2; }
    publish_release "$2"
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
