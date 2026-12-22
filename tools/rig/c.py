#!/usr/bin/env python3
"""c.py out [ctx screen x,y,w,h [js]] ... : 部分を 2 倍で撮って横に並べる（js は - で無し）。scroll は screen+NN"""
import sys,os,json,urllib.request
out=os.path.abspath(sys.argv[1]); a=sys.argv[2:]; jobs=[]
while a:
    ctx,sc,box,js=a[0],a[1],a[2],a[3]; a=a[4:]
    j={"ctx":ctx,"wait":900,"scroll":0,"face":"","sheet":""}
    if "+" in sc: sc,s=sc.rsplit("+",1); j["scroll"]=int(s)
    if "@" in sc: sc,j["sheet"]=sc.split("@",1)
    if ":" in sc: sc,j["face"]=sc.split(":",1)
    j["screen"]=sc
    if js.startswith("new Promise"): js=f"Promise.race([{js},new Promise(r=>setTimeout(()=>r('時間切れ'),9000))])"
    if js!="-": j["js"]=js
    if box!="-":
        x,y,w,h=map(int,box.split(",")); j["clip"]={"x":x,"y":y,"width":w,"height":h}
    jobs.append(j)
r=urllib.request.Request("http://localhost:"+os.environ.get("RIG","8790"),data=json.dumps({"out":out,"zoom":1,"jobs":jobs}).encode())
print(urllib.request.urlopen(r,timeout=100).read().decode())
