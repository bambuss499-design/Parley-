#!/usr/bin/env bash
set -euo pipefail
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
cat > "$tmp/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
if [ "$1" = api ]; then
  case "$4" in
    *build-windows.yml*) id=11 ;;
    *build-apk.yml*) id=12 ;;
    *build-calls.yml*) id=13 ;;
    *) exit 1 ;;
  esac
  jq -n --arg sha "$GITHUB_SHA" --arg branch "$GITHUB_REF_NAME" --arg conclusion "${MOCK_CONCLUSION:-success}" --argjson id "$id" '{workflow_runs:[{id:$id, head_sha:$sha, head_branch:$branch, event:"push", status:"completed", conclusion:$conclusion, created_at:"2026-01-01T00:00:00Z"}]}'
elif [ "$1 $2" = 'run download' ]; then
  id=$3; dir=${9}; mkdir -p "$dir"
  case "$id" in
    11) echo x > "$dir/Parley-Desktop-v1.0.0-x64-Setup.exe"; echo x > "$dir/Parley-Desktop-v1.0.0-x64-Portable.zip" ;;
    12) echo x > "$dir/Parley-v1.0.0-arm64.apk"; echo "${MOCK_SIGNING:-debug}" > "$dir/Parley-v1.0.0-arm64.apk.signing" ;;
    13) echo x > "$dir/calls-release.apk"; echo stable > "$dir/calls-release.apk.signing" ;;
    *) exit 1 ;;
  esac
else exit 1; fi
MOCK
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" GITHUB_SHA=abcd GITHUB_REF_NAME=arena/test GITHUB_REPOSITORY=owner/repo
"$root/scripts/collect-builds.sh" "$tmp/output"
grep -q 'signing: debug' "$tmp/output/READ-ME-FIRST.txt"
grep -q 'signing: stable' "$tmp/output/READ-ME-FIRST.txt"
if MOCK_CONCLUSION=failure "$root/scripts/collect-builds.sh" "$tmp/failure" >/dev/null 2>&1; then echo 'Failed build was accepted' >&2; exit 1; fi
if MOCK_SIGNING=unknown "$root/scripts/collect-builds.sh" "$tmp/unknown" >/dev/null 2>&1; then echo 'Unknown signing was accepted' >&2; exit 1; fi
echo 'Combined build collector tests passed.'
