#!/usr/bin/env bash
# Build command used by the Vercel project "parley-site".
# The Vercel account has no GitHub login connection, so deployments are file
# uploads rather than git-linked builds. This script fetches the site from the
# public repository and copies website/ verbatim into the output directory.
set -euo pipefail

REPO=https://github.com/bambuss499-design/Parley-.git
FALLBACK_BRANCH=arena/c3e4f6b3-parley

git clone --depth 1 --branch main "$REPO" src 2>/dev/null || true
if [ ! -f src/website/index.html ]; then
  rm -rf src
  git clone --depth 1 --branch "$FALLBACK_BRANCH" "$REPO" src
fi
test -f src/website/index.html

rm -rf dist && mkdir -p dist
cp -R src/website/. dist/
rm -rf dist/README.md dist/DEPLOY.md dist/vercel.json
find dist -type f | sort
