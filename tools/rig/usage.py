"""この会話で使った量（トークン）。引数に時刻（ISO・UTC）を渡すと、そこから後だけも出す。"""
import json,glob,sys,os
seen={}; since=sys.argv[1] if len(sys.argv)>1 else None
for p in glob.glob(os.path.expanduser("~/.claude/projects/*kaimono-note/**/*.jsonl"),recursive=True):
    for l in open(p,errors="ignore"):
        try: d=json.loads(l)
        except Exception: continue
        m=d.get("message") or {}; u=m.get("usage")
        if u and m.get("id"): seen[m["id"]]=(d.get("timestamp",""),u)
def tot(rows):
    k=("input_tokens","cache_creation_input_tokens","cache_read_input_tokens","output_tokens")
    return {x:sum((u.get(x) or 0) for _,u in rows) for x in k}, len(rows)
f=lambda t:"新しく読んだ %.2f百万・書いた %.2f百万・控えから読み直した %.1f百万（%d 回）"%((t[0]["input_tokens"]+t[0]["cache_creation_input_tokens"])/1e6,t[0]["output_tokens"]/1e6,t[0]["cache_read_input_tokens"]/1e6,t[1])
rows=sorted(seen.values(),key=lambda x:x[0]); print("全部：",f(tot(rows))); print("始まり",rows[0][0],"終わり",rows[-1][0])
if since: print("それから：",f(tot([r for r in rows if r[0]>=since])))
