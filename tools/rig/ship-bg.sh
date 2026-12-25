#!/bin/bash
# 使い方: ship-bg.sh [台本…] … コミット済みの姿だけを、別の作業場（/tmp/kn-ship）から ship.js で流す。
# KN_SHIP_AT=コミット を付けると、そこまで（一度の増えの門に当たるとき、分けて流す）。
# 門が回っているあいだも、手元では次の編集に入れる。結果は /tmp/kn-ship.txt（最後の行が「おわり」）。
cd "$(dirname "$0")/../.."; b=$(git rev-parse --abbrev-ref HEAD); W=/tmp/kn-ship
git fetch -q origin main || { echo "origin main を取れない"; exit 1; }
git merge-base --is-ancestor origin/main HEAD || { echo "止めた：main が先に進んでいる。手元で取りこんでから"; exit 1; }
[ -d $W ] || git worktree add -q --detach $W HEAD
git -C $W reset -q --hard && git -C $W checkout -q --detach && git -C $W reset -q --hard "${KN_SHIP_AT:-$b}" || exit 1   # 頭の reset は、前の回が取りこみの競合で止まった跡を流す。枝の名は借りない（ship.js の KN_SHIP_BRANCH）
for t in "${@}"; do [ -f "tests/$t.js" ] || { echo "止めた：台本が無い：$t"; exit 1; }; done   # 門の最後で気づくと数分むだになる
( cd $W; export KN_SHIP_BRANCH="$b" KN_PORT=8799 NODE_PATH=/opt/node22/lib/node_modules; node .claude/ship.js "$@" > /tmp/kn-ship.txt 2>&1
  echo "おわり $(TZ=Asia/Tokyo date +%H:%M)" >> /tmp/kn-ship.txt; pkill -f "http.server 8799" ) </dev/null >/dev/null 2>&1 &
echo "流している：$(git -C $W log -1 --format='%h %s')"
