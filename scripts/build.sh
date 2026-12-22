#!/usr/bin/env bash
# Build everything: Sculta assets (optional), client wasm, web bundle. Server wasm is built by wrangler.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${SCULTA:-}" ]; then
  for f in assets/sculta/*.sculta; do
    n=$(basename "$f" .sculta)
    "$SCULTA" eval --scene --out "web/public/models/$n.glb" "$f" >/dev/null
  done
  echo "assets: rebuilt from Sculta"
fi

cargo build -p client --target wasm32-unknown-unknown --release
wasm-bindgen --target web --out-dir web/src/pkg target/wasm32-unknown-unknown/release/client.wasm
(cd web && npm install --silent && npm run build)
echo "web/dist ready"
