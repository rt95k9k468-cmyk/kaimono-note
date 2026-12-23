#!/bin/bash
# kit.sh out light|dark js1 js2 … … social を開いて js を実行した五つの電話を並べる（S＝screens.social）
O=$(realpath -m "$1"); cd "$(dirname "$0")"; T=$2; shift 2; A=(); m=11
for j in "$@"; do A+=("phone/$T/0/15:$m" social - "new Promise(ok=>{const S=KN.screens.social,L=KN.store.social,P=(r)=>L.list('people').find(p=>(p.roles||[]).includes(r));$j;setTimeout(()=>ok(1),1400)})"); m=$((m+1)); done
python3 c.py $O "${A[@]}" | grep -v '^$'
