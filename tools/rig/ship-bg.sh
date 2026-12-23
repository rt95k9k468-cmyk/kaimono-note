#!/bin/bash
# 使い方: ship-bg.sh [台本…] … コミット済みの姿だけを、別の作業場（/tmp/kn-ship）から ship.js で流す。
# 門が回っているあいだも、手元では次の編集に入れる。結果は /tmp/kn-ship.txt（最後の行が「おわり」）。
cd "$(dirname "$0")/../.."; b=$(git rev-parse --abbrev-ref HEAD); W=/tmp/kn-ship
git fetch -q origin main || { echo "origin main を取れない"; exit 1; }
git merge-base --is-ancestor origin/main HEAD || { echo "止めた：main が先に進んでいる。手元で取りこんでから"; exit 1; }
[ -d $W ] || git worktree add -q --detach $W HEAD
git -C $W checkout -q --detach && git -C $W reset -q --hard "$b" || exit 1   # 枝の名は借りない（ship.js の KN_SHIP_BRANCH）
( cd $W; export KN_SHIP_BRANCH="$b" KN_PORT=8799 NODE_PATH=/opt/node22/lib/node_modules; node .claude/ship.js "$@" > /tmp/kn-ship.txt 2>&1
  echo "おわり $(TZ=Asia/Tokyo date +%H:%M)" >> /tmp/kn-ship.txt; pkill -f "http.server 8799" ) </dev/null >/dev/null 2>&1 &
echo "流している：$(git log -1 --format='%h %s')"
