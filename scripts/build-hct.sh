#!/bin/sh
# Rebuild the small, offline HCT runtime without shipping npm dependencies.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
npm install --prefix "$work" --no-audit --no-fund @material/material-color-utilities@0.3.0 esbuild@0.25.12
cp scripts/hct-entry.mjs "$work/entry.mjs"
"$work/node_modules/.bin/esbuild" "$work/entry.mjs" --bundle --platform=neutral --format=cjs --target=es2015 --minify --legal-comments=none --banner:js="// Google Material Color Utilities 0.3.0 (HCT), Apache-2.0. See ../licenses/NOTICE.txt." --outfile=miniprogram/utils/hct.js
