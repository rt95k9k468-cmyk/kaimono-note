#!/bin/bash
# 自分が立てた撮影の台（rig.js）だけを止めて立て直す
pkill -f "node rig.js"
for i in $(seq 40); do pgrep -f "node rig.js" >/dev/null || break; sleep 0.2; done
pgrep -f "node rig.js" >/dev/null && pkill -9 -f "node rig.js" && sleep 0.5
cd "$(dirname "$0")"; mkdir -p /tmp/kn; L=/tmp/kn/rig.log; rm -f $L
(NODE_PATH=/opt/node22/lib/node_modules DPR=${DPR:-1} setsid node rig.js > $L 2>&1 &)
for i in $(seq 40); do grep -q up $L 2>/dev/null && break; sleep 0.2; done
tail -1 $L
python3 q.py phone/light todo "new Promise(r=>setTimeout(()=>r(1),2500))" >/dev/null 2>&1
