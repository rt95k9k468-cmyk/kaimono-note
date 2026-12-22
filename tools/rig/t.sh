#!/bin/bash
# 使い方: t.sh 台本… （既定は3本ずつ。P=1 で一本ずつ。並べて走らせ、要る行だけ出す）
cd "$(dirname "$0")/../.."; mkdir -p /tmp/kn
export NODE_PATH=/opt/node22/lib/node_modules
printf '%s\n' "$@" | xargs -P "${P:-3}" -I{} sh -c 'node tests/{}.js > /tmp/kn/t-{}.log 2>&1; r=$?; echo "{} $r $(tail -1 /tmp/kn/t-{}.log | cut -c1-120)"; grep -E "^ *(✗|×|NG|FAIL|✖)" /tmp/kn/t-{}.log | cut -c1-260 | head -8'
