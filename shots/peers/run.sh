#!/bin/sh
# 対等の試作（docs/sync.md「対等にする」）。リポジトリの写しに patch.py を当て、3台をつないで確かめる。約40秒。対1 で tests/sync-peers.js にして消す。
#   ops   … iPad・Surface での操作が三台そろうか    fuzz … 電波なしで三台が同時に書いて、消えないか    ops.js … いまの写しの端末で通る操作の数
set -e
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); APP=$(mktemp -d); export APP NODE_PATH=${NODE_PATH:-/opt/node22/lib/node_modules} NODE_NO_WARNINGS=1
cd "$ROOT" && cp -r index.html sw.js manifest.webmanifest js css fonts icons img data sync tests "$APP/" && python3 "$HERE/patch.py" "$APP"
KN_PORT=8871 node "$HERE/peers.js" ops > "$APP/ops.txt" 2>&1 & A=$!
KN_PORT=8872 node "$HERE/peers.js" fuzz > "$APP/fuzz.txt" 2>&1 & B=$!
node "$HERE/ops.js" > "$APP/now.txt" 2>&1 & C=$!
wait $A || true; wait $B || true; wait $C || true
cat "$APP/ops.txt" "$APP/fuzz.txt"; tail -n 8 "$APP/now.txt"
pkill -f "http.server 887[12] --directory $APP" || true; rm -rf "$APP"
