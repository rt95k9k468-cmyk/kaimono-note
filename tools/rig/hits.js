/* 44px に足りない的を「種類 名前 幅×高さ」で並べる（::after などの広がりも、押して自分が当たるかで数える。60 で頭打ち）。
   使い方：RIG=8793 python3 tools/rig/q.py phone/light todo "$(sed 1,3d tools/rig/hits.js)"。紙を開いていれば、いちばん上の紙の中だけ。
   頭の註は外して渡す（return のあとに改行が入ると、何も返らない）。 */
(()=>{const vis=e=>{const r=e.getBoundingClientRect();return r.width>4&&r.height>4&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&getComputedStyle(e).visibility!=="hidden"&&e.checkVisibility({opacityProperty:true})};
 const top=[...document.querySelectorAll(".note-pop.is-open,.sheet.is-open")].pop();const root=top||document.body;
 const hit=(e,x,y)=>{const t=document.elementFromPoint(x,y);return !!t&&(e===t||e.contains(t))};
 const out=[];
 for(const e of root.querySelectorAll('button,a[href],[role=button],[role=tab],[role=switch],input:not([type=hidden]),select,textarea,summary,label.check')){if(!vis(e)||e.disabled)continue;const r=e.getBoundingClientRect();
  const cx=Math.min(Math.max(r.left+r.width/2,2),innerWidth-2),cy=Math.min(Math.max(r.top+r.height/2,2),innerHeight-2);if(!hit(e,cx,cy))continue;
  let l=0,ri=0,u=0,d=0;while(l<30&&hit(e,cx-l-1,cy)&&cx-l>1)l++;while(ri<30&&hit(e,cx+ri+1,cy)&&cx+ri<innerWidth-1)ri++;while(u<30&&hit(e,cx,cy-u-1)&&cy-u>1)u++;while(d<30&&hit(e,cx,cy+d+1)&&cy+d<innerHeight-1)d++;
  const w=l+ri+1,h=u+d+1;if(w<43.5||h<43.5){const lim=r.top<4||r.bottom>innerHeight-4;out.push("."+String(e.className).trim().split(" ").join(".")+" "+(e.getAttribute("aria-label")||e.textContent.trim().replace(/\s+/g," ")||e.placeholder||e.className).slice(0,14)+" "+(w>59?"60+":w)+"×"+(h>59?"60+":h)+(lim?"端":""))}}
 return out.length+" "+out.join(" ｜ ")})()
