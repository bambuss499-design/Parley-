#!/usr/bin/env bash
set -euo pipefail
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
export MOCK_SHA=$(git rev-parse HEAD) MOCK_BRANCH="release-test-branch" MOCK_LOG="$tmp/published" MOCK_ROOT="$root"
cat > "$tmp/bin/git" <<'GIT'
#!/usr/bin/env bash
case "$*" in
  'rev-parse --show-toplevel') echo "$MOCK_ROOT" ;;
  'rev-parse HEAD') echo "$MOCK_SHA" ;;
  'branch --show-current') echo "$MOCK_BRANCH" ;;
  *) exit 1 ;;
esac
GIT
chmod +x "$tmp/bin/git"
cat > "$tmp/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
if [ "$1 $2" = 'repo view' ]; then echo 'owner/repo'; exit; fi
if [ "$1" = api ]; then
  id=${2##*/}
  case "$id" in
    1) path='.github/workflows/build-windows.yml' ;;
    2) path='.github/workflows/build-apk.yml' ;;
    3) path='.github/workflows/build-calls.yml' ;;
    4) path='.github/workflows/build-extension.yml' ;;
    *) exit 1 ;;
  esac
  jq -n --arg path "${MOCK_PATH:-$path}" --arg sha "${MOCK_BUILD_SHA:-$MOCK_SHA}" --arg branch "${MOCK_BUILD_BRANCH:-$MOCK_BRANCH}" '{path:$path,head_sha:$sha,head_branch:$branch,conclusion:"success"}'
  exit
fi
if [ "$1 $2" = 'run download' ]; then
  id=$3; dir=${7}; mkdir -p "$dir"
  case "$id" in
    1) echo data > "$dir/Parley-Desktop-v1.0.0-x64-Setup.exe"; echo data > "$dir/Parley-Desktop-v1.0.0-x64-Portable.zip" ;;
    2) echo data > "$dir/Parley-v1.0.0-arm64.apk"; echo "${MOCK_SIGNING:-stable}" > "$dir/Parley-v1.0.0-arm64.apk.signing" ;;
    3) echo data > "$dir/calls-release.apk"; echo stable > "$dir/calls-release.apk.signing" ;;
    4) echo data > "$dir/Parley-Bridge.zip" ;;
  esac
  exit
fi
if [ "$1 $2" = 'release create' ]; then
  shift 3
  count=0
  for arg in "$@"; do case "$arg" in */assets/*) count=$((count + 1));; esac; done
  echo "$count" > "$MOCK_LOG"
  exit
fi
exit 1
MOCK
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH"
cd "$root"
if scripts/publish-release.sh '../bad' 1 2 3 4 >/dev/null 2>&1; then echo 'Invalid tag was accepted' >&2; exit 1; fi
if MOCK_SIGNING=debug scripts/publish-release.sh test 1 2 3 4 >/dev/null 2>&1; then echo 'Debug-signed app was accepted' >&2; exit 1; fi
[ ! -e "$MOCK_LOG" ]
if MOCK_BUILD_SHA=other scripts/publish-release.sh test 1 2 3 4 >/dev/null 2>&1; then echo 'Wrong commit was accepted' >&2; exit 1; fi
if MOCK_BUILD_BRANCH=other scripts/publish-release.sh test 1 2 3 4 >/dev/null 2>&1; then echo 'Wrong branch was accepted' >&2; exit 1; fi
if MOCK_PATH=.github/workflows/other.yml scripts/publish-release.sh test 1 2 3 4 >/dev/null 2>&1; then echo 'Wrong workflow was accepted' >&2; exit 1; fi
[ ! -e "$MOCK_LOG" ]
if scripts/publish-release.sh test 1 - 3 4 >/dev/null 2>&1; then echo 'Missing app was accepted without explicit partial release' >&2; exit 1; fi
[ ! -e "$MOCK_LOG" ]
scripts/publish-release.sh test 1 2 3 4
[ "$(cat "$MOCK_LOG")" = 5 ]
ALLOW_PARTIAL=1 scripts/publish-release.sh test 1 - 3 4
[ "$(cat "$MOCK_LOG")" = 4 ]
echo 'Unified release gates passed with mocked GitHub.'
