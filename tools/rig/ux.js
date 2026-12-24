/* 使いやすさを数で見る：最初の一画面に丸ごと入る行（合格線は字でなくこちら）と字・押せる所の大きさ（当たりを一画素ずつ探る）・親指から遠い所。
   node tools/rig/ux.js ／ ほかの版は KNURL=http://localhost:8791/ node tools/rig/ux.js（同じ見本で測る） */
const rig=require("./rig.js");
const measure=()=>{
  const H=innerHeight,W=innerWidth,SEL='button,a[href],[role=button],[role=tab],[role=checkbox],[role=switch],input,textarea,select,summary';
  const sheet=[...document.querySelectorAll(".sheet.is-open")].pop(),root=sheet||document.body,bar=sheet?H:document.querySelector("#tabbar").getBoundingClientRect().top;
  const own=(e,x,y)=>{if(x<0||y<0||x>=W||y>=H)return false;const t=document.elementFromPoint(x,y);return !!t&&t.closest(SEL)===e};
  const hits=[],texts=[];
  for(const e of root.querySelectorAll(SEL)){
    const r=e.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;if(!r.width||!r.height||!own(e,cx,cy))continue;
    const far=(dx,dy)=>{let n=0;while(n<60&&own(e,cx+dx*(n+1),cy+dy*(n+1)))n++;return n};
    hits.push({n:(e.getAttribute("aria-label")||e.textContent||e.className||"").replace(/\s+/g," ").trim().slice(0,14),w:far(1,0)+far(-1,0)+1,h:far(0,1)+far(0,-1)+1,y:Math.round(cy)});
  }
  const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(tw.nextNode()){
    const t=tw.currentNode,s=t.nodeValue.trim(),p=t.parentElement;if(!s||/SCRIPT|STYLE/.test(p.tagName))continue;
    const g=document.createRange();g.selectNodeContents(t);const r=g.getBoundingClientRect();
    if(r.width<1||r.bottom>bar||r.top<0||r.left>=W||r.right<=0)continue;
    const at=document.elementFromPoint(Math.min(W-1,Math.max(0,r.left+r.width/2)),r.top+r.height/2);if(!at||!(at===p||p.contains(at)||at.contains(p)))continue;
    texts.push({y:Math.round(r.top),s:s.slice(0,12),f:parseFloat(getComputedStyle(p).fontSize),n:s.length,seat:!!p.closest(".screen.is-active")});
  }
  const ROW=".tl-row,.item-wrap,.price-row,.note-row,.nt-row,.sc-row,.sd-row,.arc-log-row,.diet-slot,.d-row";
  const lines=[...root.querySelectorAll(ROW)].filter(e=>{const r=e.getBoundingClientRect();if(!r.height||r.top<0||r.bottom>bar)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&e.contains(t)});
  const own1=texts.filter(t=>t.seat).map(t=>t.y);
  return {first:sheet?Math.round(sheet.getBoundingClientRect().top):Math.min(...own1),lines:lines.length,chars:texts.reduce((a,t)=>a+t.n,0),tiny:texts.filter(t=>t.f<12).reduce((a,t)=>a+t.n,0),
    last:texts.filter(t=>t.y>bar-150).sort((a,b)=>b.y-a.y).slice(0,3).map(t=>t.s),hits:hits.length,small:hits.filter(h=>Math.min(h.w,h.h)<44).map(h=>`${h.n} ${h.w}×${h.h}`),
    far:sheet?hits.filter(h=>h.y<H*.35).map(h=>`${h.n} y${h.y}`):[],H};
};
const SCENES=[["archive"],["notes"],["todo"],["list"],["social"],["diet"],["todo","＋"],["list","＋"],["todo","紙"]];
(async()=>{const b=await rig.launch(),c=await rig.getCtx("phone/light");
  const rows=await Promise.all(SCENES.map(async([seat,what])=>{try{const p=await rig.mk(c.ctx,c.V,c.off,c.clk);p.setDefaultTimeout(6000);await p.goto(rig.U);await p.waitForFunction(()=>window.KN&&KN.store&&KN.app);
    await p.evaluate(s=>KN.app.showScreen(s),seat);await p.waitForTimeout(1300);
    if(what==="＋")await p.click(".add-fab");if(what==="紙")await p.click("#screen-todo .tl-row .item-name");if(what)await p.waitForTimeout(1100);
    const r=await p.evaluate(measure);await p.close();return [seat+(what||""),r]}catch(e){return [seat+(what||""),{err:e.message.slice(0,120)}]}}));
  for(const [k,r] of rows)console.log(r.err?`${k} ！${r.err}`:`${k}｜初め y${r.first}｜行 ${r.lines}｜字 ${r.chars}（12px未満 ${r.tiny}）｜終わり ${r.last.join("・")}｜押せる ${r.hits}、44未満 ${r.small.length}：${r.small.slice(0,12).join("、")}${r.far.length?`｜上の方 ${r.far.join("、")}`:""}`);
  await b.close();process.exit(0)})();
