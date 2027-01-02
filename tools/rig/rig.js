/* 手元の撮影台：架空の見本を一度だけ入れた頁を開いたまま持ち、要求ごとに読み直して撮る（使い方は tools/README.md の「rig」）。
   KNURL を渡すと、ほかの版（別の口で配ったもの）を同じ見本で見る。 */
const http=require("http"),fs=require("fs"),path=require("path");
const R=path.join(__dirname,"../..");
const {ensureServer,URL:HERE}=require(R+"/tests/lib"),U=process.env.KNURL||HERE;
const src=fs.readFileSync(R+"/tools/shots.js","utf8");
const seedSrc=src.slice(src.indexOf("async function seed()"),src.indexOf("/* 頁の中で走る。紙を開く。 */"));
const openSrc=src.slice(src.indexOf("async function openSheet("),src.indexOf("async function shoot("));
async function extra(){
  const S=KN.store,U=KN.util,day=(n)=>{const d=new Date();d.setDate(d.getDate()+n);return U.dayKey(d)};
  const st=S.get();const cat=(n)=>{const c=(st.categories||[]).find(c=>c.name.includes(n));return c&&c.id};
  const [a,b]=st.stores;
  for(const [n,c,p] of [["ほうれん草","野菜",178],["豚こま","肉",398],["しょうゆ","調味",268],["ヨーグルト","乳",158]]){const x=S.addProduct({name:n,categoryId:cat(c)});if(x){S.addItem(x.id);S.addPrice(x.id,{storeId:a.id,price:p,amount:1,date:day(-2)});}}
  const mv={"牛乳":"乳","卵":"卵","食パン":"パン","洗剤":"日用"};S.update(s=>{for(const p of s.products){const c=mv[p.name]&&cat(mv[p.name]);if(c)p.categoryId=c;}});
  S.addTodo({title:"歯医者",due:day(2),time:"18:30",minutes:40,kind:"event"});
  S.addTodo({title:"忘年会",due:day(4),time:"19:00",minutes:120,kind:"event"});
  S.addTodo({title:"帰省",due:day(7),endDay:day(11),kind:"event"});
  S.addTodo({title:"年賀状を書く"});S.addTodo({title:"本棚の整理"});
  S.addEntry({date:day(0),type:"done",title:"散歩"});
  /* 試しの日記（架空） */
  S.update(s=>{s.archive=s.archive||{};s.archive.days=s.archive.days||[];
    const mk=(k,memo)=>{const at=new Date(k+"T21:00:00").toISOString();s.archive.days=s.archive.days.filter(d=>d.date!==k);s.archive.days.push({date:k,memo,createdAt:at,updatedAt:at,wake:"06:40",sleep:"23:10"})};
    const y=new Date().getFullYear(),md=(n)=>day(n).slice(4);
    for(const n of [-1,0,1,2,3,4,5]){
      if(n<=0)mk(day(n),"07:20\u2060\n駅まで歩く。息が白い。角のパン屋はまだ閉まっていた。\n\n12:10\u2060\n会議が早く終わったので、川沿いを遠回りして戻る。水が低く、石の頭が出ている。\n\n21:00\u2060\n本を三十頁。よく眠れそうだ。");
      mk((y-1)+md(n),"08:10\u2060\n朝から雨。傘を持って出たのに帰りには止んでいた。夕方、柚子を二つ買う。\n\n20:30\u2060\n湯に浮かべて長く入った。");
      mk((y-2)+md(n),"19:40\u2060\n古い机をやっと片づけた。引き出しから切符が三枚。どこへ行ったときのものか思い出せない。");
    }});
  /* 六つの棚の見本（架空） */
  try{const at=(n)=>new Date(Date.now()-n*864e5).toISOString(),N=(id,title,notebook,body,n,x)=>({id,title,body,notebook,tags:[],fav:false,createdAt:at(n+2),updatedAt:at(n),deletedAt:null,...x});
   await KN.notes.addMany([N("v1","朝の散歩で考えたこと","thinking","歩くと考えが進むのはなぜか。\n## きょうの問い\n歩幅と文の長さは似ている。",3,{fav:true}),N("v2","川の本を読む","reading","第一章まで。",5,{tags:["川"]}),N("v3","四月の授業の組み立て","teaching","導入・本題・まとめ",9),N("v4","統計の復習","learning","分散と標準偏差",12,{tags:["数"]}),N("v5","台所の道具","living","包丁は二本",20),N("v6","前の手帳","archive","昔の控え",40)]);}catch(e){console.log("notes",e.message)}
  const L=S.social;try{const h=L.add("households",{name:"試しの家"});
   L.add("people",{displayName:"試しの自分",roles:["self"],sex:"male",birthDate:"1988-05-01",householdId:h.id});
   L.add("people",{displayName:"試しの妻",roles:["spouse"],sex:"female",birthDate:"1989-01-09",householdId:h.id});
   L.add("people",{displayName:"試しの子",roles:["child"],sex:"female",birthDate:"2022-01-20",householdId:h.id});
   const mom=L.add("people",{displayName:"試しの母",roles:["mother"],sex:"female",birthDate:"1958-02-11"}),fr=L.add("people",{displayName:"試しの友人",roles:["friend"]});
   /* 見本の記録（架空） */
   L.add("gifts",{direction:"received",date:day(-3),item:"りんご",occasion:"お歳暮",amount:4000,personIds:[mom.id]});L.add("gifts",{direction:"given",date:day(-9),item:"湯のみ",occasion:"誕生日",amount:3500,personIds:[fr.id]});
   L.add("gifts",{direction:"given",date:day(-34),item:"花",occasion:"その他",amount:2200,personIds:[mom.id]});L.add("interactions",{date:day(-3),type:"meet",personIds:[fr.id],memo:"川沿いの店で昼を食べた"});
   L.add("trips",{title:"帰省",start:day(7),end:day(11),personIds:[mom.id]});}catch(e){console.log("social",e.message)}
}
const VIEWS={phone:{w:393,h:793,top:0,bottom:34,touch:1,bar:59},plus:{w:428,h:879,top:0,bottom:34,touch:1,bar:47},pad:{w:820,h:1180,top:24,bottom:20,touch:1},desk:{w:1440,h:900,top:0,bottom:0},small:{w:375,h:647,top:0,bottom:0,touch:1,bar:20},side:{w:852,h:393,top:0,bottom:21,l:59,touch:1}};
let browser;const ctxs={};
async function getCtx(key){ // key: phone/light/0/14:20/xl/full  (view/theme/dayoffset/時刻/字の大きさ/使いこんだ量の記録＝full.js)
  if(ctxs[key])return ctxs[key];
  return ctxs[key]=(async()=>{
    const [v,theme,off="0",clk="14:20",size="std",more]=key.split("/");const V=VIEWS[v];
    const ctx=await browser.newContext({serviceWorkers:"block",viewport:{width:V.w,height:V.h},deviceScaleFactor:+(process.env.DPR||1),...(V.touch?{hasTouch:true,isMobile:true}:{}),timezoneId:"Asia/Tokyo"});
    await ctx.addInitScript(()=>{try{localStorage.setItem("kn-export-nudge","9999-12-31");localStorage.setItem("kn-moment-seen","9999-12-31");sessionStorage.setItem("kn-book-first","off");if(!sessionStorage.getItem("kn-todo-face"))sessionStorage.setItem("kn-todo-face","today")}catch(_){}});
    const page=await mk(ctx,V,+off,clk);
    await page.goto(U);await page.waitForFunction(()=>window.KN&&KN.store&&KN.app);await page.waitForTimeout(400);
    await page.evaluate(`(${seedSrc.trim()})()`);await page.evaluate(`(${extra.toString()})()`);if(more==="full")await page.evaluate(`(${require("./full.js").toString()})()`);
    await page.evaluate(z=>{KN.store.update(s=>{s.settings.textSize=z})},size);await page.waitForTimeout(1200);await page.close();
    return {ctx,V,off:+off,clk,theme};
  })();
}
async function mk(ctx,V,off,clk){
  const page=await ctx.newPage();page._errs=[];page.on("pageerror",e=>page._errs.push(String(e)));page.on("console",m=>{if(m.type()==="error"&&!/ERR_|Failed to load/.test(m.text()))page._errs.push(m.text().slice(0,160))});
  const cdp=await ctx.newCDPSession(page);await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets:{top:V.top,bottom:V.bottom,left:V.l||0,right:V.l||0}}).catch(e=>console.log("safe",e.message));
  const now=new Date();const [h,m]=clk.split(":").map(Number);const t=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+off,h-9,m));
  await page.clock.install({time:t});return page;
}
async function shot(j){ // {ctx, screen, face, sheet, scroll, js, dpr}
  const c=await getCtx(j.ctx);const page=await mk(c.ctx,c.V,c.off,c.clk);
  await page.addInitScript(f=>{try{sessionStorage.setItem("kn-todo-face",f)}catch(_){}} ,j.face||"today");
  await page.goto(U);await page.waitForFunction(()=>window.KN&&KN.store&&KN.app);await page.waitForTimeout(250);
  await page.evaluate(t=>{if(t==="dark")document.documentElement.setAttribute("data-theme","dark")},c.theme);
  if(j.css)await page.addStyleTag({content:j.css});
  await page.evaluate(id=>KN.app.showScreen(id),j.screen);await page.waitForTimeout(500);
  if(j.sheet){await page.evaluate(`(${openSrc.trim()})(${JSON.stringify(j.sheet)})`);await page.waitForTimeout(800);}
  let out=null;if(j.js){out=await page.evaluate(j.js).catch(e=>"JS:"+e.message);await page.waitForTimeout(j.wait||500);}
  if(j.scroll){await page.evaluate(y=>{const s=KN.app.scrollerOf(document.querySelector(".screen.is-active"));if(s)s.scrollTop=y},j.scroll);await page.waitForTimeout(350);}
  await page.waitForTimeout(700);
  const tcol=c.V.bar?await page.evaluate(()=>getComputedStyle(document.body).backgroundColor):"";const buf=j.noshot?null:await page.screenshot(j.clip?{clip:j.clip}:{});const errs=page._errs;await page.close();const tc=buf&&c.V.bar?tcol:"";return {buf,out,errs,V:c.V,tc,label:[j.ctx,j.screen,j.face,j.sheet,j.scroll].filter(Boolean).join(" ")};
}
async function sheet(rs,file,zoom=1){
  const p=await browser.newPage({viewport:{width:400,height:400},deviceScaleFactor:1});
  await p.setContent(`<style>body{margin:0;padding:10px;background:#777;display:flex;gap:10px;width:max-content;align-items:flex-start;font:11px sans-serif;color:#fff}img{display:block}</style>`+rs.filter(r=>r.buf).map(r=>`<div>${r.label}${r.tc?`<div style="height:${r.V.bar*zoom}px;background:${r.tc};color:${/^rgb\((\d+)/.exec(r.tc)&&+/^rgb\((\d+)/.exec(r.tc)[1]<90?"#fff":"#111"};font:600 ${16*zoom}px sans-serif;display:flex;justify-content:space-between;align-items:center;padding:0 ${30*zoom}px">14:20<span>5G</span></div>`:""}<img style="width:${(r.buf.readUInt32BE(16))*zoom}px" src="data:image/png;base64,${r.buf.toString("base64")}"></div>`).join(""));
  await p.waitForTimeout(120);await p.screenshot({path:file,fullPage:true});await p.close();
}
const launch=async()=>{if(!process.env.KNURL)await ensureServer();return browser=await require("playwright").chromium.launch()};
module.exports={launch,getCtx,mk,shot,U};
if(require.main===module)(async()=>{await launch();
 http.createServer((q,s)=>{let b="";q.on("data",d=>b+=d);q.on("end",async()=>{try{const r=JSON.parse(b);const t=Date.now();const rs=await Promise.all(r.jobs.map(j=>shot(j).catch(e=>({label:j.ctx+" "+j.screen,errs:[e.message.slice(0,300)]}))));if(r.out)await sheet(rs,r.out,r.zoom||1);
   s.end(rs.map(x=>`${x.label}${x.out!=null?" → "+(typeof x.out==="string"?x.out:JSON.stringify(x.out)):""}${x.errs&&x.errs.length?" !! "+x.errs.join(" | "):""}`).join("\n")+`\n${Date.now()-t}ms\n`)}catch(e){s.end("ERR "+e.stack+"\n")}})}).listen(+process.env.RIG||8790);console.log("up")})();
