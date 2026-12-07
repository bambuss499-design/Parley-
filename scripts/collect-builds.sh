#!/usr/bin/env bash
# Collect only successful, same-commit artifacts from the three build workflows.
# The companion and Android APKs may be debug-signed; disclose that in bundle.
set -euo pipefail
: "${GITHUB_REPOSITORY:?}" "${GITHUB_SHA:?}" "${GITHUB_REF_NAME:?}"
out=${1:-combined-artifacts}
mkdir -p "$out/windows" "$out/android" "$out/calls"
wait_for_build() {
  local workflow=$1 json run state conclusion
  for ((attempt=0; attempt<180; attempt++)); do
    json=$(gh api --method GET "repos/$GITHUB_REPOSITORY/actions/workflows/$workflow/runs" -f "head_sha=$GITHUB_SHA" -f "branch=$GITHUB_REF_NAME" -f per_page=100)
    run=$(jq -c --arg sha "$GITHUB_SHA" --arg branch "$GITHUB_REF_NAME" '[.workflow_runs[] | select(.head_sha == $sha and .head_branch == $branch and (.event == "push" or .event == "workflow_dispatch"))] | sort_by(.created_at) | reverse | .[0] // empty' <<<"$json")
    if [ -n "$run" ]; then
      state=$(jq -r '.status' <<<"$run")
      conclusion=$(jq -r '.conclusion // ""' <<<"$run")
      if [ "$state" = completed ]; then
        if [ "$conclusion" != success ]; then echo "$workflow failed or was cancelled ($conclusion)." >&2; return 1; fi
        jq -r '.id' <<<"$run"
        return 0
      fi
    fi
    echo "Waiting for $workflow at $GITHUB_SHA..." >&2
    sleep 30
  done
  echo "Timed out waiting for $workflow." >&2
  return 1
}
windows=$(wait_for_build build-windows.yml)
android=$(wait_for_build build-apk.yml)
calls=$(wait_for_build build-calls.yml)
gh run download "$windows" --repo "$GITHUB_REPOSITORY" --name Parley-Desktop-v1.0.0-Windows-x64 --dir "$out/windows"
gh run download "$android" --repo "$GITHUB_REPOSITORY" --name Parley-v1.0.0-arm64-apk --dir "$out/android"
gh run download "$calls" --repo "$GITHUB_REPOSITORY" --name ParleyCalls-Android-apk --dir "$out/calls"
for path in "$out/windows/Parley-Desktop-v1.0.0-x64-Setup.exe" "$out/windows/Parley-Desktop-v1.0.0-x64-Portable.zip" "$out/android/Parley-v1.0.0-arm64.apk" "$out/android/Parley-v1.0.0-arm64.apk.signing" "$out/calls/calls-release.apk" "$out/calls/calls-release.apk.signing"; do
  [ -s "$path" ] || { echo "Missing or empty build artifact: $path" >&2; exit 1; }
done
app_signing=$(cat "$out/android/Parley-v1.0.0-arm64.apk.signing")
calls_signing=$(cat "$out/calls/calls-release.apk.signing")
case "$app_signing" in debug|stable) ;; *) echo 'Unknown Android signing mode' >&2; exit 1;; esac
case "$calls_signing" in debug|stable) ;; *) echo 'Unknown companion signing mode' >&2; exit 1;; esac
cat > "$out/READ-ME-FIRST.txt" <<NOTES
Parley test bundle

Source commit: $GITHUB_SHA
Windows build run: $windows
Parley Android build run: $android (signing: $app_signing)
ParleyCalls Android build run: $calls (signing: $calls_signing)

Android requires signed APKs. Signing is free. A debug-signed APK from CI may
use a different key next time and may not update your installation; uninstalling
can delete app data. Back up first. For stable updates, retain the same free
self-generated signing key and follow docs/android-signing.md in the source.

ParleyCalls background notifications and voice are experimental and not verified
on a physical device. They are not cellular/Telecom or emergency calls. Some
requested features, including general automatic undo, are not implemented.
NOTES
