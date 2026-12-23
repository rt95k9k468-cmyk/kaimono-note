#!/bin/bash
# 設定の頁を並べて撮る： set.sh 出力 見た目 頁 頁 …（頁+NN で送る）
O=$(realpath -m "$1"); V=$2; shift 2; A=()
for p in "$@"; do s=0; q=$p; case $p in *+*) q=${p%%+*}; s=${p##*+};; esac
 if [ "$q" = root ]; then A+=("$V" "settings+$s" - -); else A+=("$V" "settings" - "(KN.screens.settings.goTo([{id:'',top:0},{id:'$q',top:0}]), setTimeout(()=>{const l=[...document.querySelectorAll('#screen-settings .set-layer')].pop()||document.querySelector('#screen-settings');const sc=[l,...l.querySelectorAll('*')].filter(e=>e.scrollHeight>e.clientHeight+20&&/auto|scroll/.test(getComputedStyle(e).overflowY))[0];if(sc)sc.scrollTop=$s},500),0)"); fi; done
python3 "$(dirname "$0")/c.py" $O "${A[@]}" | grep -v '^$' | tail -3
