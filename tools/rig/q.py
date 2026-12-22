import sys,os,json,urllib.request
ctx,sc,js=sys.argv[1:4]
if js.startswith("new Promise"): js=f"Promise.race([{js},new Promise(r=>setTimeout(()=>r('時間切れ'),9000))])"
r=urllib.request.Request("http://localhost:"+os.environ.get("RIG","8790"),data=json.dumps({"jobs":[{"ctx":ctx,"screen":sc,"js":js,"noshot":True,"wait":300}]}).encode())
print(urllib.request.urlopen(r,timeout=60).read().decode())
