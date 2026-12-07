#!/usr/bin/env bash
# Publish only pre-verified matching artifacts. Use '-' for a missing group
# after two failed builds and set ALLOW_PARTIAL=1 to explicitly disclose it.
set -euo pipefail
if [ "$#" -ne 5 ]; then
  echo "Usage: $0 TAG WINDOWS_RUN ANDROID_RUN CALLS_RUN EXTENSION_RUN" >&2
  exit 2
fi
tag=$1; windows=$2; android=$3; calls=$4; extension=$5
case "$tag" in ''|-*|*[!a-zA-Z0-9._-]*) echo 'Invalid release tag' >&2; exit 2;; esac
sha=$(git rev-parse HEAD)
branch=$(git branch --show-current)
[ -n "$branch" ] || { echo 'A checked-out branch is required' >&2; exit 2; }
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/assets" "$tmp/windows" "$tmp/android" "$tmp/calls" "$tmp/extension"
missing=''
for entry in "windows:$windows" "android:$android" "calls:$calls" "extension:$extension"; do
  kind=${entry%%:*}; id=${entry#*:}
  if [ "$id" = '-' ]; then missing="$missing $kind"; continue; fi
  case "$id" in ''|*[!0-9]*) echo "Invalid $kind run ID" >&2; exit 2;; esac
  case "$kind" in
    windows) path='.github/workflows/build-windows.yml'; artifact='Parley-Desktop-v1.0.0-Windows-x64' ;;
    android) path='.github/workflows/build-apk.yml'; artifact='Parley-v1.0.0-arm64-apk' ;;
    calls) path='.github/workflows/build-calls.yml'; artifact='ParleyCalls-Android-apk' ;;
    extension) path='.github/workflows/build-extension.yml'; artifact='Parley-browser-extension' ;;
  esac
  run=$(gh api "repos/$repo/actions/runs/$id")
  [ "$(printf '%s' "$run" | jq -r .path)" = "$path" ] &&
  [ "$(printf '%s' "$run" | jq -r .head_sha)" = "$sha" ] &&
  [ "$(printf '%s' "$run" | jq -r .head_branch)" = "$branch" ] &&
  [ "$(printf '%s' "$run" | jq -r .conclusion)" = success ] || { echo "Run $id is not a successful matching $kind build" >&2; exit 1; }
  gh run download "$id" --name "$artifact" --dir "$tmp/$kind"
done
if [ -n "$missing" ] && [ "${ALLOW_PARTIAL:-0}" != 1 ]; then echo "Missing build groups:$missing" >&2; exit 1; fi
if [ "$windows" != '-' ]; then
  cp "$tmp/windows/Parley-Desktop-v1.0.0-x64-Setup.exe" "$tmp/windows/Parley-Desktop-v1.0.0-x64-Portable.zip" "$tmp/assets/"
fi
if [ "$android" != '-' ]; then
  [ "$(cat "$tmp/android/Parley-v1.0.0-arm64.apk.signing")" = stable ] || { echo 'Parley APK is not stably signed' >&2; exit 1; }
  cp "$tmp/android/Parley-v1.0.0-arm64.apk" "$tmp/assets/"
fi
if [ "$calls" != '-' ]; then
  [ "$(cat "$tmp/calls/calls-release.apk.signing")" = stable ] || { echo 'ParleyCalls APK is not stably signed' >&2; exit 1; }
  cp "$tmp/calls/calls-release.apk" "$tmp/assets/ParleyCalls-v1.0.0-arm64.apk"
fi
if [ "$extension" != '-' ]; then cp "$tmp/extension/Parley-Bridge.zip" "$tmp/assets/"; fi
shopt -s nullglob
files=("$tmp/assets/"*)
[ "${#files[@]}" -gt 0 ] || { echo 'No deliverables supplied' >&2; exit 1; }
for file in "${files[@]}"; do [ -s "$file" ] || { echo "Empty deliverable: $file" >&2; exit 1; }; done
printf 'Build from commit %s.\n\n' "$sha" > "$tmp/notes.txt"
[ -z "$missing" ] || printf 'Missing build groups:%s.\n\n' "$missing" >> "$tmp/notes.txt"
printf '%s\n' 'Android upgrades require the same application ID and signing certificate as the installed app. Test migration with backups first.' '' 'Companion pairing, encrypted chat, relay and foreground push-to-talk are experimental and unaudited. Experimental opt-in ten-minute invitations and Android background notifications are not device-verified; voice conversations use speech recognition and TTS, not cellular/Telecom calls. Automatic general undo is not implemented; foreground away/autopilot is read-only. No physical Android device, Galaxy A56, deployed relay, live voice session or Arena browser tab has been verified.' '' 'See docs/companion.md and docs/android-signing.md in the source for setup and limitations.' >> "$tmp/notes.txt"
gh release create "$tag" "${files[@]}" --target "$sha" --title "Parley $tag" --prerelease --notes-file "$tmp/notes.txt"
