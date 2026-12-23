#!/bin/bash
# 使い方: snap.sh 台本… （いまの作業中の姿を /tmp/kn-snap/N へ写し、その写しで台本を裏で回す。写したあとは、すぐ次の編集に入れる）
# 名前の代わりに --all で tests/run-all.js のぜんぶ。
# 結果は /tmp/kn-snap/N/T.txt（一本一行。落ちた項目だけ下に）、細かくは /tmp/kn-snap/N/<台本>.log。P=並べる本数（既定3）。
cd "$(dirname "$0")/../.."; mkdir -p /tmp/kn-snap
[ "$1" = --all ] || for t in "$@"; do [ -f "tests/$t.js" ] || { echo "無い台本：$t（$(ls tests | grep -i -- "${t%%-*}" | tr '\n' ' ')）"; exit 1; }; done
n=1; while [ -e /tmp/kn-snap/$n ]; do n=$((n+1)); done
D=/tmp/kn-snap/$n; mkdir -p $D/app; git ls-files -co --exclude-standard | tar cf - --ignore-failed-read -T - 2>/dev/null | tar xf - -C $D/app
port=$((8800+n)); while (exec 3<>/dev/tcp/127.0.0.1/$port) 2>/dev/null; do port=$((port+1)); done   # ほかの配り口が使っている番号は避ける
export NODE_PATH=/opt/node22/lib/node_modules KN_PORT=$port; echo "$D （$KN_PORT）"
if [ "$1" = --all ]; then   # ぜんぶ（tests/run-all.js。落ちたものと最後の一行だけ T.txt に）
  ( cd $D/app; node tests/run-all.js -j "${P:-5}" > $D/T.txt 2>&1; echo "おわり $(TZ=Asia/Tokyo date +%H:%M)" >> $D/T.txt; pkill -f "http.server $KN_PORT" ) </dev/null >/dev/null 2>&1 &
  exit 0
fi
( cd $D/app; printf '%s\n' "$@" | xargs -P "${P:-3}" -I{} sh -c 'node tests/{}.js > '$D'/{}.log 2>&1; r=$?; echo "{} $r $(tail -1 '$D'/{}.log | cut -c1-120)"; [ $r = 0 ] || grep -E "^ *(✗|×|NG|FAIL|✖)" '$D'/{}.log | cut -c1-260 | head -8' > $D/T.txt 2>&1
  echo "おわり $(TZ=Asia/Tokyo date +%H:%M)" >> $D/T.txt; pkill -f "http.server $KN_PORT" ) </dev/null >/dev/null 2>&1 &
