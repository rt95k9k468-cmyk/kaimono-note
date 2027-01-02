/* 毎日する15のことを、起動した daily（今日）から実際に押して測る：手数・指の移動・的の大きさ・上1/3に手を伸ばす回数・待ち・見積もりの秒。
   node tools/rig/flows.js ／ 前の版は KNURL=http://localhost:8791/ node tools/rig/flows.js（同じ見本）。名前で絞る：flows.js 食事 体重
   見積もり（KLM を指に読み替えたもの。版どうしを比べるための物差しで、本当の秒ではない）：
   考える 1.2s（紙や面が変わるたび）＋ 指 0.1+0.15*log2(D/W+1)s ＋ 押す 0.08s（長押し 0.45・払う 0.25）＋ 打つ 0.25s/字。待ち（次の的が止まって押せるまでの実測）は、考えるより長いぶんだけ足す。 */
const rig=require("./rig.js");
const SEAT=(n)=>`#tabbar .tab-${n}`,SEG=(t)=>`text=.seg-btn=${t}`,FAB=".add-fab",CART="#screen-todo .wk-cart",OK=".sheet.is-open .sheet-ok,.sheet.is-open .btn-primary",ROW="text=#screen-todo .tl-open=買い物へ行く";
/* 一手：{tap 的}（"text=器=字" は字で選ぶ）・{type 字}・{swipe dx}・{hold 的}・{out 1}（小窓の外）。m:0 は考えずに続けて押す手。 */
const day=(n)=>{const d=new Date(Date.now()+9*36e5+n*864e5);return d.toISOString().slice(0,10)},md=(n)=>day(n).replace(/^\d+-0?(\d+)-0?(\d+)$/,"$1/$2");
const LM=(()=>{const d=new Date(Date.now()+9*36e5);d.setUTCDate(0);return `${d.getUTCMonth()+1}/15`})();   // 先月の15日（月の初めに走らせても、一つ前の月に居る日）
const FLOWS={
  "次の予定を見る":[],
  "用事を済ませる":[{tap:"#screen-todo .tl-row .check"}],
  "用事を足す":[{tap:FAB},{type:"牛乳を買う"},{tap:OK,m:0}],
  "明日へ送る":[{tap:ROW},{tap:".sheet.is-open .js-hop"}],
  "時刻を直す":[{tap:ROW},{tap:".sheet.is-open .js-row-time"},{swipe:[0,-40],on:".note-wheel"},{tap:OK,m:0}],
  "買うものを足す":[{tap:CART},{tap:FAB},{type:"みそ"},{tap:OK,m:0}],
  "店で印を付ける・戻す":[{tap:CART},{tap:"#screen-list .check"},{tap:".toast button"}],
  "日記を一行書く":[{tap:SEAT("archive")},{tap:".js-desk-write"},{type:"川沿いを歩いた"},{tap:".sheet.is-open .btn-primary",m:0}],
  "きのうを読む":[{tap:SEAT("archive")},{swipe:[220,0]}],
  "食事を書く":[{tap:SEAT("diet")},{tap:"text=#screen-diet .diet-slot=夕食"},{type:"さんま"}],
  "体重を書く":[{tap:SEAT("diet")},{tap:"#screen-diet .hl-hero.is-kg"},{focus:".sheet.is-open input"},{type:"64.2"},{tap:OK,m:0}],
  "ノートを書く":[{tap:SEAT("notes")},{tap:FAB},{tap:"text=button=ノート"},{type:"授業の案"}],
  "さがす":[{tap:".js-search-btn"},{type:"牛乳"}],
  "いただき物を書く":[{tap:SEAT("social")},{tap:FAB},{tap:"text=.sheet.is-open button=もらった"},{tap:"text=.sheet.is-open button=試しの母"},{tap:".sheet.is-open .js-item"},{type:"みかん"},{tap:"text=.sheet.is-open button=追加",m:0}],
  "値段を確かめる":[{tap:CART},{tap:SEG("価格")}],
  /* ＋を押したまま上へなぞって離す道（trace は列の行の名） */
  "＋から・買うもの":[{trace:"買うもの"},{type:"みそ"},{tap:OK,m:0}],
  "＋から・日記":[{trace:"日記"},{type:"川沿いを歩いた"},{tap:OK,m:0}],
  "＋から・食事":[{trace:"食事"},{type:"さんま"},{tap:OK,m:0}],
  "＋から・体重":[{trace:"体重"},{focus:".sheet.is-open input"},{type:"64.2"},{tap:OK,m:0}],
  "＋から・ノート":[{trace:"ノート"},{type:"授業の案"}],
  "＋から・いただき物":[{trace:"贈り物"},{tap:"text=.sheet.is-open button=もらった"},{tap:"text=.sheet.is-open button=試しの母"},{tap:".sheet.is-open .js-item"},{type:"みかん"},{tap:OK,m:0}],
  "＋から・さがす":[{trace:"検索"},{type:"牛乳"}],
  /* 週に何度か（名に「週・」。何も付けずに走らせたときの合計には入れない） */
  "週・予定を二日あとへ":[{tap:ROW},{tap:".sheet.is-open .js-row-due"},{tap:`.pop-cal-day[data-day="${day(2)}"]`},{tap:OK,m:0}],
  "週・くり返しを足す":[{tap:FAB},{type:"ごみ出し 毎週火曜"},{tap:OK,m:0}],
  "週・来週を見る":[{tap:SEG("週")},{tap:"#screen-todo .js-wk-next, #screen-todo .wk-next"}],
  "週・先月の日記を読む":[{tap:SEAT("archive")},{tap:".js-day-title"},{tap:".mp-head .js-prev"},{tap:`.mp-cell[aria-label^="${LM.replace("/","月")}日"]`}],
  "週・先月の日を打って読む":[{tap:".js-search-btn"},{type:LM},{tap:"[data-place=when] .sa-row:last-child"}],
  "週・きのうの夕食を書く":[{tap:SEAT("diet")},{swipe:[220,0]},{tap:"text=#screen-diet .diet-slot=夕食"},{type:"さんま"}],
  "週・三つ一度に買うもの":[{tap:CART},{tap:FAB},{type:"牛乳 卵 パン"},{tap:OK,m:0}],
  "週・人を見る":[{tap:SEAT("social")},{tap:"text=#screen-social .sc-tab=人"},{tap:"text=#screen-social button=試しの母"}],
};
/* 頁の中：的が押せるまで待ち、中心・当たりの幅と高さ・待った ms を返す */
/* 端末の鍵盤（336px）。打つ欄に字を打つあいだ下に立ち、下の釦は押せない。隠れた釦を押すには、鍵盤の「完了」で閉じる一手が要る。
   見える高さも縮めて伝える（iPhone と同じく visualViewport）。欄を離れれば消える。 */
const KB=336;
const keyboard=(h)=>{const a=document.activeElement;if(document.getElementById("rig-kb")||!a||a.readOnly||a.inputMode==="none")return;
  const k=document.createElement("div"),vv=window.visualViewport,full=innerHeight,tell=()=>vv.dispatchEvent(new Event("resize"));k.id="rig-kb";k.style.cssText=`position:fixed;left:0;right:0;top:${full-h}px;height:${h}px;background:#cfd2d8;z-index:2147483647`;
  document.documentElement.append(k);Object.defineProperty(vv,"height",{configurable:true,get:()=>full-h});tell();
  const off=()=>setTimeout(()=>{const n=document.activeElement;if(!k.isConnected||(n&&(n.isContentEditable||/INPUT|TEXTAREA/.test(n.tagName))&&!n.readOnly))return;removeEventListener("focusout",off,true);k.remove();delete vv.height;tell()},60);addEventListener("focusout",off,true)};
const find=async([sel,limit])=>{
  const pick=()=>{if(sel.startsWith("text=")){const i=sel.lastIndexOf("="),box=sel.slice(5,i),t=sel.slice(i+1);const all=[...document.querySelectorAll(box)].filter(e=>e.getClientRects().length);return all.find(e=>e.textContent.replace(/\s+/g,"")===t)||all.find(e=>e.textContent.replace(/\s+/g,"").startsWith(t))||all.find(e=>e.textContent.replace(/\s+/g,"").includes(t))}
    return [...document.querySelectorAll(sel)].filter(e=>e.getClientRects().length).pop()&&[...document.querySelectorAll(sel)].find(e=>{const r=e.getBoundingClientRect();return r.width&&r.bottom>0&&r.top<innerHeight})};
  const t0=performance.now();let last=null,still=0;
  while(performance.now()-t0<limit){
    const e=pick();
    if(e){const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);
      if(h&&(e===h||e.contains(h)||(h.classList.contains("note-pop-cover")&&e.closest(".sheet-foot"))||h.closest(sel.startsWith("text=")?"button,a,[role=button]":sel)===e)&&!e.disabled){
        const k=[Math.round(x),Math.round(y),Math.round(r.width)].join();still=k===last&&!document.getAnimations().some(n=>n.playState==="running"&&n.timeline===document.timeline&&n.effect&&n.effect.target&&n.effect.target.contains(e)&&n.effect.target!==document.documentElement&&n.effect.getComputedTiming().iterations!==Infinity)?still+1:0;if(still>=3){
          const own=(a,b)=>{const q=document.elementFromPoint(a,b);return !!q&&(q===e||e.contains(q)||(q.closest("button,a,[role=button],[role=checkbox],input,textarea")===e)||(q.classList.contains("note-pop-cover")&&a>=r.left&&a<r.right&&b>=r.top&&b<r.bottom))};
          const far=(dx,dy)=>{let n=0;while(n<400&&own(x+dx*(n+1),y+dy*(n+1)))n++;return n};
          return {x:Math.round(x),y:Math.round(y),w:far(1,0)+far(-1,0)+1,h:far(0,1)+far(0,-1)+1,wait:Math.max(0,Math.round(performance.now()-t0-50))}}
        last=k}}
    await new Promise(ok=>requestAnimationFrame(ok));
  }
  const e=pick();return {miss:sel,seen:!!e,at:e&&JSON.stringify(e.getBoundingClientRect())};
};
async function run(name,steps,c){
  const p=await rig.mk(c.ctx,c.V,c.off,c.clk);p.setDefaultTimeout(8000);const out={name,taps:0,holds:0,swipes:0,chars:0,px:0,top:0,small:99,wait:0,sec:0,path:[]};
  try{
    await p.goto(rig.U);await p.waitForFunction(()=>window.KN&&KN.store&&KN.app);await p.waitForTimeout(250);
    await p.evaluate(()=>KN.app.showScreen("todo"));await p.waitForTimeout(700);
    let at=[290,560],first=true;const H=c.V.h;   // 右手の親指が休んでいる所
    for(const s of steps){
      if(s.type){await p.waitForTimeout(80);const ok=await p.evaluate(()=>/INPUT|TEXTAREA/.test(document.activeElement.tagName)||document.activeElement.isContentEditable);
        if(!ok){out.path.push("！欄に居ない");}else{await p.evaluate(keyboard,KB);await p.waitForTimeout(260);await p.keyboard.type(s.type,{delay:10});await p.waitForTimeout(220)}out.chars+=s.type.length;out.sec+=s.type.length*.25;continue}
      const M=s.m===0||first?0:1.2;first=false;
      if(s.trace){   // ＋に触れて 24px 上げると列が立つ。名の行まで動かして離す（一手）
        const cdp=await p.context().newCDPSession(p),send=(type,x,y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x,y}]});
        const f=await p.evaluate(()=>{const r=[...document.querySelectorAll(".add-fab")].find(e=>e.getClientRects().length).getBoundingClientRect();return [r.left+r.width/2,r.top+30,Math.min(r.width,r.height)]});
        await send("touchStart",f[0],f[1]);for(let i=1;i<=3;i++){await send("touchMove",f[0],f[1]-i*8);await p.waitForTimeout(16)}await p.waitForTimeout(250);
        const q=await p.evaluate((l)=>{const e=[...document.querySelectorAll(".fab-menu-b")].find(x=>x.textContent.includes(l));if(!e)return null;const r=e.getBoundingClientRect();return [r.right-60,r.top+r.height/2,r.height]},s.trace);
        if(!q){out.path.push("！列に無い "+s.trace);out.bad=1;break}
        for(let i=1;i<=5;i++){await send("touchMove",f[0]+(q[0]-f[0])*i/5,f[1]-24+(q[1]-f[1]+24)*i/5);await p.waitForTimeout(16)}await p.waitForTimeout(200);await send("touchEnd");   // 勢いのまま離すと、撮影用のブラウザは次の一押しを click にしない
        const D=Math.hypot(at[0]-f[0],at[1]-f[1]),E=Math.hypot(f[0]-q[0],f[1]-q[1]);out.px+=D+E;out.taps++;out.small=Math.min(out.small,q[2]);if(q[1]<H/3)out.top++;
        out.sec+=M+.1+.15*Math.log2(D/f[2]+1)+.08+.15+.1+.15*Math.log2(E/q[2]+1);at=[q[0],q[1]];out.path.push(`＋→${s.trace} ${Math.round(q[0])},${Math.round(q[1])}`);await p.waitForTimeout(500);continue}
      if(s.out){await p.touchscreen.tap(30,90);out.taps++;const D=Math.hypot(at[0]-30,at[1]-90);out.px+=D;out.top++;at=[30,90];out.sec+=M+.1+.15*Math.log2(D/80+1)+.08;out.path.push("外");await p.waitForTimeout(350);continue}
      if(s.swipe){let from=[at[0],420];if(s.on){const r=await p.evaluate(find,[s.on,3000]);if(r.miss){out.path.push("！"+r.miss);break}from=[r.x,r.y]}else if(s.swipe[0]>0)from=[90,560];
        const cdp=await p.context().newCDPSession(p),send=(type,x,y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x,y}]});
        await send("touchStart",...from);for(let i=1;i<=8;i++){await send("touchMove",from[0]+s.swipe[0]*i/8,from[1]+s.swipe[1]*i/8);await p.waitForTimeout(10)}await send("touchEnd");
        const D=Math.hypot(at[0]-from[0],at[1]-from[1]);out.px+=D+Math.hypot(...s.swipe);out.swipes++;at=[from[0]+s.swipe[0],from[1]+s.swipe[1]];out.sec+=M+.25+.1+.15*Math.log2(D/80+1);out.path.push("払う");await p.waitForTimeout(500);continue}
      if(s.focus){if(await p.evaluate(()=>/INPUT|TEXTAREA/.test(document.activeElement.tagName)))continue;s.tap=s.focus}   // 欄に居れば押さなくてよい
      let r=await p.evaluate(find,[s.tap||s.hold,1500]);
      if(r.miss&&await p.evaluate(()=>!!document.getElementById("rig-kb"))){   // 鍵盤の下に隠れている：「完了」で閉じてから
        const kx=c.V.w-34,ky=H-KB-22,D=Math.hypot(at[0]-kx,at[1]-ky);await p.evaluate(()=>document.activeElement.blur());
        out.taps++;out.px+=D;out.sec+=M+.1+.15*Math.log2(D/44+1)+.08;at=[kx,ky];out.path.push("鍵盤を閉じる");await p.waitForTimeout(420);r=await p.evaluate(find,[s.tap||s.hold,1500])}
      if(r.miss&&r.seen){await p.evaluate(([q])=>{const sc=KN.app.scrollerOf(document.querySelector(".screen.is-active"));if(sc)sc.scrollTop+=260},[0]);out.swipes++;out.sec+=.6;out.path.push("送る");await p.waitForTimeout(250);r=await p.evaluate(find,[s.tap||s.hold,1500])}
      if(r.miss){out.path.push("！"+r.miss+(r.seen?" 隠れ "+r.at:""));out.bad=1;break}
      const D=Math.hypot(at[0]-r.x,at[1]-r.y),W=Math.min(r.w,r.h);
      out.px+=D;out.wait+=r.wait;out.small=Math.min(out.small,W);if(r.y<H/3)out.top++;
      out.sec+=Math.max(M,r.wait/1000)+.1+.15*Math.log2(D/W+1)+(s.hold?.45:.08);at=[r.x,r.y];
      if(s.hold){const cdp=await p.context().newCDPSession(p);await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:r.x,y:r.y}]});await p.waitForTimeout(620);await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});out.holds++}
      else{await p.touchscreen.tap(r.x,r.y);out.taps++}
      out.path.push(`${(s.tap||s.hold).replace(/^text=.*=/,"").replace(/^.*\s/,"")} ${r.x},${r.y} ${r.w}×${r.h}${r.wait>60?` 待${r.wait}`:""}`);
    }
    await p.waitForTimeout(250);if(process.env.SHOT)await p.screenshot({path:`/tmp/kn/flow-${name}.png`});
    if(!steps.length)out.path.push(await p.evaluate(()=>{const b=document.querySelector("#tabbar").getBoundingClientRect().top;return "見えている行："+[...document.querySelectorAll("#screen-todo .tl-row")].filter(r=>{const q=r.getBoundingClientRect();return q.top>0&&q.bottom<=b+4}).length+"、題 "+[...document.querySelectorAll("#screen-todo .tl-row .item-name")].map(e=>Math.round(e.getBoundingClientRect().top)).filter(y=>y<b).join("/")}));
    out.err=p._errs.slice(0,2);
  }catch(e){out.path.push("！"+e.message.slice(0,140));out.bad=1}
  await p.close();return out;
}
module.exports={FLOWS,run};
if(require.main===module)(async()=>{const b=await rig.launch(),want=process.argv.slice(2);
  const names=Object.keys(FLOWS).filter(n=>want.length?want.some(w=>n.includes(w)):!n.startsWith("週・"));const got={};let i=0;
  await Promise.all([0,1,2,3].map(async(l)=>{const c=await rig.getCtx("phone/light/0/14:2"+l);while(i<names.length){const n=names[i++];const f=FLOWS[n];got[n]=await run(n,Array.isArray(f)?f:f.now,c)}}));
  for(const n of names){const r=got[n];console.log(`${r.bad?"！":" "}${n}｜押す${r.taps}${r.holds?`＋長押し${r.holds}`:""}${r.swipes?`＋払う${r.swipes}`:""}${r.chars?`＋${r.chars}字`:""}｜指 ${Math.round(r.px)}px｜上1/3 ${r.top}｜的 ${r.small===99?"-":r.small}｜待 ${r.wait}ms｜約${r.sec.toFixed(1)}秒${process.env.PATHS||r.bad?`\n     ${r.path.join(" → ")}`:""}${r.err&&r.err.length?" !! "+r.err.join("|"):""}`)}
  console.log("合計 約"+names.reduce((a,n)=>a+got[n].sec,0).toFixed(1)+"秒・押す "+names.reduce((a,n)=>a+got[n].taps,0));
  await b.close();process.exit(0)})();
